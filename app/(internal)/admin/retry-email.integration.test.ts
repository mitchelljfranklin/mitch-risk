import { randomUUID } from "node:crypto";

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const retryMocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  sendTestEmail: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "retry-email-test-actor",
    roleId: "retry-email-test-role",
    permissions: [],
  })),
  getCurrentUser: vi.fn(async () => null),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/db/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/audit")>();
  return {
    ...actual,
    logAudit: retryMocks.logAudit,
  };
});

vi.mock("@/lib/email/mailer", () => ({
  sendEmail: retryMocks.sendEmail,
  sendTestEmail: retryMocks.sendTestEmail,
}));

import { retryEmailSendAction } from "@/app/(internal)/admin/actions";
import {
  addUtcDays,
  formatUtcDateInput,
  utcDayStartOf,
} from "@/lib/calendar-dates";
import {
  createAssessment,
  revokeAssessmentToken,
  sendAssessment,
} from "@/lib/db/assessments";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { createVendor } from "@/lib/db/vendors";
import { isEmailRetryable } from "@/lib/email/retry-policy";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";

const PREFIX = `Retry Email Test ${randomUUID()}`;
let templateId = "";
let vendorId = "";
let assessmentId = "";
let dueDate = "";

function buildQuestion(): QuestionInput {
  return {
    text: "Do you enforce MFA?",
    type: "YES_NO",
    helpText: "",
    riskWeight: "HIGH",
    required: true,
    options: [],
    expectedAnswer: "YES",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
  };
}

async function createFailedLog(fields: {
  type: string;
  sentTo?: string;
  assessmentId?: string | null;
  subject?: string;
  sentAt?: Date;
  dedupeKey?: string | null;
}) {
  return prisma.notificationLog.create({
    data: {
      type: fields.type,
      sentTo: fields.sentTo ?? "retry@example.test",
      subject: fields.subject ?? `Retry ${fields.type}`,
      status: "FAILED",
      errorMessage: "SMTP failed",
      assessmentId: fields.assessmentId ?? null,
      ...(fields.sentAt ? { sentAt: fields.sentAt } : {}),
      ...(fields.dedupeKey !== undefined
        ? { dedupeKey: fields.dedupeKey }
        : {}),
    },
    select: { id: true },
  });
}

function formDataWithLog(logId: string) {
  const formData = new FormData();
  formData.set("logId", logId);
  return formData;
}

beforeAll(async () => {
  const template = await createTemplate({
    name: `${PREFIX} Template`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  await addQuestion(section.id, buildQuestion());
  await publishTemplate(template.id);
  templateId = template.id;
  const vendor = await createVendor({
    name: `${PREFIX} Vendor`,
    contactName: "",
    contactEmail: "retry-vendor@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  vendorId = vendor.id;
  dueDate = "2030-02-20";
  const assessment = await createAssessment(vendor.id, {
    title: `${PREFIX} Assessment`,
    templateId: template.id,
    dueDate,
    reviewerId: "",
  });
  await sendAssessment(assessment.id);
  assessmentId = assessment.id;
});

async function createSentAssessment(title: string, dueDateOverride?: string) {
  const assessment = await createAssessment(vendorId, {
    title,
    templateId,
    dueDate: dueDateOverride ?? dueDate,
    reviewerId: "",
  });
  await sendAssessment(assessment.id);
  return assessment.id;
}

beforeEach(() => {
  retryMocks.sendEmail.mockReset();
  retryMocks.sendEmail.mockResolvedValue({
    ok: true,
    subject: "Subject",
    notificationLogId: "log",
  });
  retryMocks.sendTestEmail.mockReset();
  retryMocks.sendTestEmail.mockResolvedValue({
    ok: true,
    message: "testSent",
  });
  retryMocks.logAudit.mockReset();
});

afterAll(async () => {
  await prisma.notificationLog.deleteMany({
    where: { sentTo: { contains: "retry" } },
  });
  await prisma.vendor.deleteMany({ where: { name: `${PREFIX} Vendor` } });
  await prisma.template.deleteMany({ where: { name: `${PREFIX} Template` } });
  await prisma.$disconnect();
});

describe("retryEmailSendAction", () => {
  it("classifies non-retryable email types", () => {
    expect(isEmailRetryable("RESET")).toBe(false);
    expect(isEmailRetryable("BOARD_PACK")).toBe(false);
    expect(isEmailRetryable("EXPIRY")).toBe(false);
    expect(isEmailRetryable("INVITE-PASSWORD")).toBe(false);
    expect(isEmailRetryable("CLARIFICATION")).toBe(true);
    expect(isEmailRetryable("INVITE")).toBe(true);
    expect(isEmailRetryable("REMINDER")).toBe(true);
    expect(isEmailRetryable("TEST")).toBe(true);
    expect(isEmailRetryable("UNKNOWN_TYPE")).toBe(false);
  });

  it("refuses to retry EXPIRY and INVITE-PASSWORD emails", async () => {
    for (const type of ["EXPIRY", "INVITE-PASSWORD"]) {
      const log = await createFailedLog({ type });
      const result = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(result).toEqual({ ok: false, message: "errors.resendFailed" });
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
    expect(retryMocks.sendEmail).not.toHaveBeenCalled();
  });

  it("refuses to retry assessment emails when the assessment is gone", async () => {
    const log = await createFailedLog({ type: "REMINDER" });
    const result = await retryEmailSendAction(
      undefined,
      formDataWithLog(log.id),
    );
    expect(result).toEqual({ ok: false, message: "errors.resendFailed" });
    expect(retryMocks.sendEmail).not.toHaveBeenCalled();
    await prisma.notificationLog.delete({ where: { id: log.id } });
  });

  it("refuses to retry portal-link emails when the token is revoked or expired", async () => {
    const revokedAssessmentId = await createSentAssessment(
      `${PREFIX} Revoked token`,
    );
    await revokeAssessmentToken(revokedAssessmentId);
    const revokedLog = await createFailedLog({
      type: "REMINDER",
      sentTo: "retry-revoked@example.test",
      assessmentId: revokedAssessmentId,
    });
    expect(
      await retryEmailSendAction(undefined, formDataWithLog(revokedLog.id)),
    ).toEqual({ ok: false, message: "errors.resendFailed" });
    await prisma.notificationLog.delete({ where: { id: revokedLog.id } });

    const expiredAssessmentId = await createSentAssessment(
      `${PREFIX} Expired token`,
    );
    await prisma.assessment.update({
      where: { id: expiredAssessmentId },
      data: { tokenExpiresAt: new Date(Date.now() - 1000) },
    });
    const expiredLog = await createFailedLog({
      type: "INVITE",
      sentTo: "retry-expired@example.test",
      assessmentId: expiredAssessmentId,
    });
    expect(
      await retryEmailSendAction(undefined, formDataWithLog(expiredLog.id)),
    ).toEqual({ ok: false, message: "errors.resendFailed" });
    await prisma.notificationLog.delete({ where: { id: expiredLog.id } });
    expect(retryMocks.sendEmail).not.toHaveBeenCalled();
  });

  it("tags a retried reminder with its dedupe window so cron does not resend it", async () => {
    const reminderDueDate = formatUtcDateInput(
      addUtcDays(utcDayStartOf(new Date()), 7),
    );
    const reminderAssessmentId = await createSentAssessment(
      `${PREFIX} Reminder due soon`,
      reminderDueDate,
    );
    const log = await createFailedLog({
      type: "REMINDER",
      sentTo: "retry-vendor@example.test",
      assessmentId: reminderAssessmentId,
    });
    try {
      const result = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(result).toEqual({ ok: true, message: "retrySuccess" });
      const updated = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(updated.dedupeKey).toBe("7d");
    } finally {
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("replaces a stale reminder dedupe window with the current retry window", async () => {
    const reminderDueDate = formatUtcDateInput(
      addUtcDays(utcDayStartOf(new Date()), 7),
    );
    const reminderAssessmentId = await createSentAssessment(
      `${PREFIX} Stale reminder window`,
      reminderDueDate,
    );
    const log = await createFailedLog({
      type: "REMINDER",
      sentTo: "retry-vendor@example.test",
      assessmentId: reminderAssessmentId,
      dedupeKey: "1d",
    });
    try {
      const result = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(result).toEqual({ ok: true, message: "retrySuccess" });
      const updated = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(updated.dedupeKey).toBe("7d");
    } finally {
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("syncs an escalation retry into the notification dedupe table", async () => {
    const sentTo = `retry-escalation-${randomUUID()}@example.test`;
    const previousSentAt = new Date("2020-01-01T00:00:00.000Z");
    const log = await createFailedLog({
      type: "ESCALATION",
      sentTo,
      assessmentId,
    });
    await prisma.notificationDedupe.create({
      data: {
        assessmentId,
        type: "ESCALATION",
        sentTo,
        dedupeKey: "",
        status: "FAILED",
        sentAt: previousSentAt,
      },
    });
    try {
      const result = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(result).toEqual({ ok: true, message: "retrySuccess" });
      expect(retryMocks.sendEmail).toHaveBeenCalledWith(
        sentTo,
        "escalation",
        expect.any(Object),
        expect.objectContaining({ assessmentId, updateLogId: log.id }),
      );
      const dedupe = await prisma.notificationDedupe.findUniqueOrThrow({
        where: {
          assessmentId_type_sentTo_dedupeKey: {
            assessmentId,
            type: "ESCALATION",
            sentTo,
            dedupeKey: "",
          },
        },
      });
      expect(dedupe.status).toBe("SENT");
      expect(dedupe.sentAt.getTime()).toBeGreaterThan(previousSentAt.getTime());
    } finally {
      await prisma.notificationDedupe.deleteMany({
        where: { assessmentId, type: "ESCALATION", sentTo },
      });
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("keeps a successful escalation retry when dedupe sync fails", async () => {
    const sentTo = `retry-escalation-fail-${randomUUID()}@example.test`;
    const log = await createFailedLog({
      type: "ESCALATION",
      sentTo,
      assessmentId,
    });
    const upsertSpy = vi
      .spyOn(prisma.notificationDedupe, "upsert")
      .mockRejectedValueOnce(new Error("dedupe down"));
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const result = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(result).toEqual({ ok: true, message: "retrySuccess" });
      expect(warnSpy).toHaveBeenCalledWith(
        "Admin: failed to update escalation notification dedupe:",
        "dedupe down",
      );
      const updatedLog = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(updatedLog.status).toBe("SENT");
    } finally {
      upsertSpy.mockRestore();
      warnSpy.mockRestore();
      await prisma.notificationDedupe.deleteMany({
        where: { assessmentId, type: "ESCALATION", sentTo },
      });
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("retries clarification emails and marks failed clarification dedupe rows sent", async () => {
    const sentTo = `retry-clarification-${randomUUID()}@example.test`;
    const log = await createFailedLog({
      type: "CLARIFICATION",
      sentTo,
      assessmentId,
      dedupeKey: "cycle-1",
    });
    await prisma.notificationDedupe.createMany({
      data: [
        {
          assessmentId,
          type: "CLARIFICATION",
          sentTo,
          dedupeKey: "cycle-1",
          status: "FAILED",
        },
        {
          assessmentId,
          type: "CLARIFICATION",
          sentTo,
          dedupeKey: "cycle-2",
          status: "FAILED",
        },
      ],
    });
    try {
      const result = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(result).toEqual({ ok: true, message: "retrySuccess" });
      expect(retryMocks.sendEmail).toHaveBeenCalledWith(
        sentTo,
        "clarification",
        expect.objectContaining({
          portalUrl: expect.stringContaining("/portal/"),
          message: expect.any(String),
        }),
        expect.objectContaining({ assessmentId, updateLogId: log.id }),
      );
      const dedupeRows = await prisma.notificationDedupe.findMany({
        where: { assessmentId, type: "CLARIFICATION", sentTo },
        orderBy: { dedupeKey: "asc" },
        select: { dedupeKey: true, status: true },
      });
      expect(dedupeRows).toEqual([
        { dedupeKey: "cycle-1", status: "SENT" },
        { dedupeKey: "cycle-2", status: "FAILED" },
      ]);
    } finally {
      await prisma.notificationDedupe.deleteMany({
        where: { assessmentId, type: "CLARIFICATION", sentTo },
      });
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("reconstructs assessment tokens when retrying a supported email", async () => {
    const log = await createFailedLog({
      type: "REMINDER",
      sentTo: "retry-vendor@example.test",
      assessmentId,
    });
    try {
      const result = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(result).toEqual({ ok: true, message: "retrySuccess" });
      expect(retryMocks.sendEmail).toHaveBeenCalledWith(
        "retry-vendor@example.test",
        "reminder",
        expect.objectContaining({
          vendorName: `${PREFIX} Vendor`,
          assessmentTitle: `${PREFIX} Assessment`,
          portalUrl: expect.stringContaining("/portal/"),
          dueDate,
          appName: expect.any(String),
        }),
        expect.objectContaining({
          assessmentId,
          updateLogId: log.id,
        }),
      );
    } finally {
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("updates sentAt and clears the error when a retry succeeds", async () => {
    const originalSentAt = new Date("2020-01-01T00:00:00.000Z");
    const log = await createFailedLog({
      type: "REMINDER",
      sentTo: "retry-vendor@example.test",
      assessmentId,
      sentAt: originalSentAt,
    });
    try {
      const result = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(result).toEqual({ ok: true, message: "retrySuccess" });
      const updated = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(updated.status).toBe("SENT");
      expect(updated.errorMessage).toBeNull();
      expect(updated.sentAt.getTime()).toBeGreaterThan(
        originalSentAt.getTime(),
      );
    } finally {
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("serializes concurrent retries so only one attempt sends email", async () => {
    const log = await createFailedLog({
      type: "REMINDER",
      sentTo: "retry-vendor@example.test",
      assessmentId,
    });
    let releaseEmail: (() => void) | undefined;
    let signalEmailStarted: (() => void) | undefined;
    const emailStarted = new Promise<void>((resolve) => {
      signalEmailStarted = resolve;
    });
    retryMocks.sendEmail.mockImplementationOnce(async () => {
      signalEmailStarted?.();
      await new Promise<void>((resolve) => {
        releaseEmail = resolve;
      });
      return {
        ok: true,
        subject: "Subject",
        notificationLogId: log.id,
      };
    });
    try {
      const firstRetry = retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      await emailStarted;
      const secondResult = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(secondResult).toEqual({
        ok: false,
        message: "errors.retryInProgress",
      });
      expect(retryMocks.sendEmail).toHaveBeenCalledTimes(1);
      releaseEmail?.();
      await expect(firstRetry).resolves.toEqual({
        ok: true,
        message: "retrySuccess",
      });
      expect(retryMocks.sendEmail).toHaveBeenCalledTimes(1);
      const updated = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(updated.status).toBe("SENT");
    } finally {
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("releases the retry claim when sending fails so it can be retried again", async () => {
    const log = await createFailedLog({
      type: "REMINDER",
      sentTo: "retry-vendor@example.test",
      assessmentId,
    });
    retryMocks.sendEmail.mockResolvedValueOnce({
      ok: false,
      subject: "Subject",
      notificationLogId: log.id,
    });
    try {
      const failedResult = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(failedResult).toEqual({
        ok: false,
        message: "errors.resendFailed",
      });
      const afterFailure = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(afterFailure.status).toBe("FAILED");

      retryMocks.sendEmail.mockResolvedValueOnce({
        ok: true,
        subject: "Subject",
        notificationLogId: log.id,
      });
      const retryResult = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(retryResult).toEqual({ ok: true, message: "retrySuccess" });
      const afterRetry = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(afterRetry.status).toBe("SENT");
    } finally {
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("does not let a stale retry overwrite the newer attempt that took over", async () => {
    const log = await createFailedLog({
      type: "REMINDER",
      sentTo: "retry-vendor@example.test",
      assessmentId,
    });
    let releaseFirst: (() => void) | undefined;
    let signalFirstStarted: (() => void) | undefined;
    const firstStarted = new Promise<void>((resolve) => {
      signalFirstStarted = resolve;
    });
    retryMocks.sendEmail.mockImplementationOnce(async () => {
      signalFirstStarted?.();
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      return {
        ok: false,
        subject: "Subject",
        notificationLogId: log.id,
      };
    });
    try {
      const firstRetry = retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      await firstStarted;
      await prisma.notificationLog.update({
        where: { id: log.id },
        data: { sentAt: new Date(Date.now() - 10 * 60 * 1000) },
      });

      retryMocks.sendEmail.mockResolvedValueOnce({
        ok: true,
        subject: "Subject",
        notificationLogId: log.id,
      });
      const takeoverResult = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(takeoverResult).toEqual({
        ok: true,
        message: "retrySuccess",
      });
      const afterTakeover = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(afterTakeover.status).toBe("SENT");

      releaseFirst?.();
      await expect(firstRetry).resolves.toEqual({
        ok: false,
        message: "errors.resendFailed",
      });
      const afterStaleFinish = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(afterStaleFinish.status).toBe("SENT");
      expect(afterStaleFinish.sentAt.getTime()).toBeGreaterThanOrEqual(
        afterTakeover.sentAt.getTime(),
      );
    } finally {
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("releases the retry claim when the mailer throws", async () => {
    const log = await createFailedLog({
      type: "REMINDER",
      sentTo: "retry-vendor@example.test",
      assessmentId,
    });
    retryMocks.sendEmail.mockRejectedValueOnce(new Error("mailer boom"));
    try {
      await expect(
        retryEmailSendAction(undefined, formDataWithLog(log.id)),
      ).rejects.toThrow("mailer boom");
      const afterThrow = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(afterThrow.status).toBe("FAILED");
      retryMocks.sendEmail.mockResolvedValueOnce({
        ok: true,
        subject: "Subject",
        notificationLogId: log.id,
      });
      await expect(
        retryEmailSendAction(undefined, formDataWithLog(log.id)),
      ).resolves.toEqual({ ok: true, message: "retrySuccess" });
    } finally {
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("recovers a stale RETRYING log after the claim window", async () => {
    const log = await createFailedLog({
      type: "REMINDER",
      sentTo: "retry-vendor@example.test",
      assessmentId,
    });
    await prisma.notificationLog.update({
      where: { id: log.id },
      data: {
        status: "RETRYING",
        sentAt: new Date(Date.now() - 10 * 60 * 1000),
      },
    });
    try {
      const result = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(result).toEqual({ ok: true, message: "retrySuccess" });
      const updated = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(updated.status).toBe("SENT");
    } finally {
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });

  it("retries TEST logs through the claimed path and updates sentAt", async () => {
    const originalSentAt = new Date("2020-01-01T00:00:00.000Z");
    const log = await createFailedLog({
      type: "TEST",
      sentTo: "retry-test@example.test",
      sentAt: originalSentAt,
    });
    try {
      const result = await retryEmailSendAction(
        undefined,
        formDataWithLog(log.id),
      );
      expect(result).toEqual({ ok: true, message: "testResent" });
      expect(retryMocks.sendTestEmail).toHaveBeenCalledWith(
        "retry-test@example.test",
        undefined,
        log.id,
        expect.any(Date),
      );
      const updated = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(updated.status).toBe("SENT");
      expect(updated.errorMessage).toBeNull();
      expect(updated.sentAt.getTime()).toBeGreaterThan(
        originalSentAt.getTime(),
      );
    } finally {
      await prisma.notificationLog.delete({ where: { id: log.id } });
    }
  });
});
