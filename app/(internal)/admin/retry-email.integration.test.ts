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
  sendTestEmail: vi.fn(),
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
    expect(isEmailRetryable("CLARIFICATION")).toBe(false);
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
});
