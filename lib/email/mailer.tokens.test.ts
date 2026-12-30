import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendMail: vi.fn().mockResolvedValue({}),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    appSetting: {
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue({}),
    },
    notificationLog: {
      create: vi.fn().mockResolvedValue({ id: "log-tokens-1" }),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  },
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn(() => ({ sendMail: mocks.sendMail })),
  },
}));

vi.mock("@/lib/env", () => ({
  env: {
    APP_URL: "https://risk.test",
    APP_ENCRYPTION_KEY: "test-encryption-key-000000000000000000",
    AUTH_SECRET: "test-auth-secret-000000000000000000000",
  },
}));

vi.mock("@/lib/settings", () => ({
  getEmailSettings: vi.fn(async () => ({
    smtpHost: "smtp.test",
    smtpPort: 587,
    smtpUser: "",
    fromAddress: "from@test",
    fromName: "Test",
    smtpPasswordConfigured: false,
  })),
  getEmailTemplateSettings: vi.fn(async () => ({
    inviteSubject: "{{appName}} invite",
    inviteBody: "Complete your review for {{appName}}.",
    invitePasswordSubject: "{{appName}} invite",
    invitePasswordBody: "Password for {{appName}}: {{portalPassword}}",
    reminderSubject: "{{appName}} reminder",
    reminderBody: "Reminder from {{appName}}.",
    escalationSubject: "Escalation",
    escalationBody: "Escalation body",
    submissionSubject: "Submission",
    submissionBody: "Submission body",
    clarificationSubject: "Clarification",
    clarificationBody: "Clarification body",
    resetSubject: "Reset",
    resetBody: "Reset body",
    expirySubject: "Expiry",
    expiryBody: "Expiry body",
  })),
  getOrganizationSettings: vi.fn(async () => ({
    name: "Acme Risk",
    supportEmail: "",
    defaultLocale: "en",
  })),
  getTrustCenterSettings: vi.fn(async () => ({
    enabled: false,
    includeInInvites: false,
  })),
  getEmailSecret: vi.fn(async () => null),
}));

import { sendEmail } from "@/lib/email/mailer";
import { prisma } from "@/lib/prisma";

describe("sendEmail template tokens", () => {
  beforeEach(() => {
    mocks.sendMail.mockClear();
    vi.mocked(prisma.notificationLog.create)
      .mockReset()
      .mockResolvedValue({ id: "log-tokens-1" } as never);
    vi.mocked(prisma.notificationLog.update)
      .mockReset()
      .mockResolvedValue({} as never);
    vi.mocked(prisma.notificationLog.updateMany)
      .mockReset()
      .mockResolvedValue({ count: 1 } as never);
  });

  it("resolves appName from organization settings for invite emails", async () => {
    const result = await sendEmail("vendor@test", "invite", {
      assessmentTitle: "Annual review",
      portalUrl: "https://risk.test/portal/token",
    });

    expect(result.ok).toBe(true);
    expect(result.subject).toBe("Acme Risk invite");
    expect(mocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Acme Risk invite",
        html: expect.stringContaining("Complete your review for Acme Risk."),
      }),
    );
  });

  it("resolves appName from organization settings for reminder emails", async () => {
    const result = await sendEmail("vendor@test", "reminder", {
      assessmentTitle: "Annual review",
      portalUrl: "https://risk.test/portal/token",
    });

    expect(result.ok).toBe(true);
    expect(result.subject).toBe("Acme Risk reminder");
    expect(mocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Acme Risk reminder",
        html: expect.stringContaining("Reminder from Acme Risk."),
      }),
    );
  });

  it("persists dedupeKey when creating the notification log", async () => {
    const result = await sendEmail(
      "vendor@test",
      "reminder",
      {
        assessmentTitle: "Annual review",
        portalUrl: "https://risk.test/portal/token",
      },
      {
        assessmentId: "assessment-1",
        dedupeKey: "7d",
        reserveDedupe: true,
      },
    );

    expect(result.ok).toBe(true);
    expect(prisma.notificationLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: "REMINDER",
        sentTo: "vendor@test",
        status: "SENT",
        dedupeKey: "7d",
        assessment: { connect: { id: "assessment-1" } },
      }),
    });
  });

  it("fences reused-log updates on the retry claim timestamp", async () => {
    const claimedAt = new Date("2026-01-01T00:00:00.000Z");
    const result = await sendEmail(
      "vendor@test",
      "reminder",
      {
        assessmentTitle: "Annual review",
        portalUrl: "https://risk.test/portal/token",
      },
      {
        updateLogId: "log-reused",
        updateLogClaimedAt: claimedAt,
      },
    );

    expect(result.ok).toBe(true);
    expect(prisma.notificationLog.updateMany).toHaveBeenCalledWith({
      where: { id: "log-reused", status: "RETRYING", sentAt: claimedAt },
      data: expect.objectContaining({
        status: "SENT",
        errorMessage: null,
        sentAt: expect.any(Date),
      }),
    });
    expect(prisma.notificationLog.update).not.toHaveBeenCalled();
  });

  it("does not send email when a dedupe-key log cannot be created", async () => {
    vi.mocked(prisma.notificationLog.create).mockRejectedValueOnce(
      new Error("db down"),
    );
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const result = await sendEmail(
        "vendor@test",
        "reminder",
        {
          assessmentTitle: "Annual review",
          portalUrl: "https://risk.test/portal/token",
        },
        { dedupeKey: "7d" },
      );
      expect(result).toEqual({
        ok: false,
        subject: "Acme Risk reminder",
        notificationLogId: "",
      });
      expect(mocks.sendMail).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });
});
