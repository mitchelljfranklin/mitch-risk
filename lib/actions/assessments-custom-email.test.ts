import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendAssessment: vi.fn(),
  getAssessmentForEmail: vi.fn(),
  setAssessmentRecipients: vi.fn(),
  sendEmail: vi.fn(),
  logAudit: vi.fn(),
  getCurrentUser: vi.fn(),
  requirePermission: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: { SEND_ASSESSMENT: "SEND_ASSESSMENT" },
}));
vi.mock("@/lib/email/mailer", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("@/lib/db/assessments", () => ({
  createAssessment: vi.fn(),
  deleteAssessment: vi.fn(),
  extendAssessmentToken: vi.fn(),
  getAssessmentAuditSnapshot: vi.fn(),
  getAssessmentForEmail: mocks.getAssessmentForEmail,
  getAssessmentPortalToken: vi.fn(),
  getAssessmentProgressByIds: vi.fn(),
  getAssessmentTitle: vi.fn(),
  listAssessmentsForExport: vi.fn(),
  regenerateAssessmentToken: vi.fn(),
  revokeAssessmentToken: vi.fn(),
  sendAssessment: mocks.sendAssessment,
  setAssessmentRecipients: mocks.setAssessmentRecipients,
  updateAssessment: vi.fn(),
}));

import {
  generateLinkAction,
  sendAssessmentAction,
  sendToCustomEmailAction,
} from "@/lib/actions/assessments";

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

describe("sendToCustomEmailAction", () => {
  beforeEach(() => {
    mocks.requirePermission.mockResolvedValue({
      id: "actor-1",
      permissions: ["assessments:create"],
    });
    mocks.getCurrentUser.mockResolvedValue({ id: "actor-1" });
    mocks.sendAssessment.mockResolvedValue({ accessToken: "portal-token" });
    mocks.getAssessmentForEmail.mockResolvedValue({
      vendorName: "Vendor",
      vendorContactEmail: "vendor@example.test",
      title: "Assessment",
      dueDate: null,
      accessToken: "portal-token",
    });
    mocks.sendEmail.mockResolvedValue({
      ok: true,
      subject: "Invite",
      notificationLogId: "log-1",
    });
    mocks.setAssessmentRecipients.mockResolvedValue(undefined);
    mocks.logAudit.mockResolvedValue(undefined);
  });

  it("rejects invalid recipients and excessive recipient lists before sending", async () => {
    await expect(
      sendToCustomEmailAction(
        formDataWith({
          assessmentId: "assessment-1",
          customEmail: "not-an-email",
        }),
      ),
    ).resolves.toEqual({ ok: false, message: "invalidInput" });
    const tooMany = Array.from(
      { length: 21 },
      (_, index) => `person-${index}@example.test`,
    ).join(",");
    await expect(
      sendToCustomEmailAction(
        formDataWith({ assessmentId: "assessment-1", customEmail: tooMany }),
      ),
    ).resolves.toEqual({ ok: false, message: "invalidInput" });
    expect(mocks.sendAssessment).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("rejects portal passwords over 72 bytes before sending or storing recipients", async () => {
    const longPassword = "é".repeat(40);
    await expect(
      sendAssessmentAction(
        formDataWith({
          assessmentId: "assessment-1",
          portalPassword: longPassword,
        }),
      ),
    ).resolves.toEqual({ ok: false, message: "passwordTooLong" });
    await expect(
      generateLinkAction(
        formDataWith({
          assessmentId: "assessment-1",
          portalPassword: longPassword,
        }),
      ),
    ).resolves.toEqual({ ok: false, message: "passwordTooLong" });
    await expect(
      sendToCustomEmailAction(
        formDataWith({
          assessmentId: "assessment-1",
          customEmail: "person@example.test",
          portalPassword: longPassword,
        }),
      ),
    ).resolves.toEqual({ ok: false, message: "passwordTooLong" });
    expect(mocks.sendAssessment).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.setAssessmentRecipients).not.toHaveBeenCalled();
  });

  it("records only recipients whose email succeeded", async () => {
    mocks.sendEmail
      .mockResolvedValueOnce({
        ok: true,
        subject: "Invite",
        notificationLogId: "log-1",
      })
      .mockResolvedValueOnce({
        ok: false,
        subject: "Invite",
        notificationLogId: "log-2",
      });
    const result = await sendToCustomEmailAction(
      formDataWith({
        assessmentId: "assessment-1",
        customEmail: "first@example.test, second@example.test",
      }),
    );
    expect(result).toEqual({
      ok: true,
      warning: true,
      message: "emailFailed",
    });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(2);
    expect(mocks.setAssessmentRecipients).toHaveBeenCalledWith("assessment-1", [
      "first@example.test",
    ]);
  });

  it("warns instead of silently succeeding when the invitation token is unavailable", async () => {
    mocks.getAssessmentForEmail.mockResolvedValueOnce({
      vendorName: "Vendor",
      vendorContactEmail: "vendor@example.test",
      title: "Assessment",
      dueDate: null,
      accessToken: null,
    });

    const result = await sendAssessmentAction(
      formDataWith({ assessmentId: "assessment-1" }),
    );

    expect(result).toEqual({
      ok: true,
      warning: true,
      message: "emailFailed",
    });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.setAssessmentRecipients).not.toHaveBeenCalled();
  });

  it("propagates recipient persistence failures after a successful send", async () => {
    mocks.setAssessmentRecipients.mockRejectedValueOnce(
      new Error("recipient store unavailable"),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(
        sendAssessmentAction(formDataWith({ assessmentId: "assessment-1" })),
      ).rejects.toThrow("recipient store unavailable");
      expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(
        "Failed to record assessment recipients:",
        "recipient store unavailable",
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("returns a warning when sending the invitation throws", async () => {
    mocks.sendEmail.mockRejectedValueOnce(new Error("mailer unavailable"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await sendAssessmentAction(
        formDataWith({ assessmentId: "assessment-1" }),
      );
      expect(result).toEqual({
        ok: true,
        warning: true,
        message: "emailFailed",
      });
      expect(errorSpy).toHaveBeenCalledWith(
        "Failed to send assessment invitation:",
        "mailer unavailable",
      );
      expect(mocks.setAssessmentRecipients).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("continues custom delivery after one recipient throws", async () => {
    mocks.sendEmail
      .mockRejectedValueOnce(new Error("mailer unavailable"))
      .mockResolvedValueOnce({
        ok: true,
        subject: "Invite",
        notificationLogId: "log-2",
      });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await sendToCustomEmailAction(
        formDataWith({
          assessmentId: "assessment-1",
          customEmail: "first@example.test, second@example.test",
        }),
      );
      expect(result).toEqual({
        ok: true,
        warning: true,
        message: "emailFailed",
      });
      expect(mocks.sendEmail).toHaveBeenCalledTimes(2);
      expect(mocks.setAssessmentRecipients).toHaveBeenCalledWith(
        "assessment-1",
        ["second@example.test"],
      );
      expect(errorSpy).toHaveBeenCalledWith(
        "Failed to send custom assessment invitation:",
        "mailer unavailable",
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("records the vendor recipient only when the invite email succeeds", async () => {
    mocks.sendEmail.mockResolvedValueOnce({
      ok: false,
      subject: "Invite",
      notificationLogId: "log-1",
    });
    const failedResult = await sendAssessmentAction(
      formDataWith({ assessmentId: "assessment-1" }),
    );
    expect(failedResult).toEqual({
      ok: true,
      warning: true,
      message: "emailFailed",
    });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    expect(mocks.setAssessmentRecipients).not.toHaveBeenCalled();

    mocks.sendEmail.mockResolvedValueOnce({
      ok: true,
      subject: "Invite",
      notificationLogId: "log-2",
    });
    const succeededResult = await sendAssessmentAction(
      formDataWith({ assessmentId: "assessment-1" }),
    );
    expect(succeededResult).toEqual({ ok: true });
    expect(mocks.setAssessmentRecipients).toHaveBeenCalledWith("assessment-1", [
      "vendor@example.test",
    ]);
  });
});
