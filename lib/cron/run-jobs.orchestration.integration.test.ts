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

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  sendBoardPackEmail: vi.fn(),
  dispatchWebhook: vi.fn(),
  storageList: vi.fn(),
  runUpdateCheck: vi.fn(),
  emailSettings: { smtpHost: "" },
  updateSettings: {
    enabled: false,
    latestVersion: "",
    releaseUrl: "",
    checkedAt: "",
    lastError: "",
  },
}));

vi.mock("@/lib/email/mailer", () => ({
  sendEmail: mocks.sendEmail,
  sendBoardPackEmail: mocks.sendBoardPackEmail,
}));

vi.mock("@/lib/webhooks", () => ({
  dispatchWebhook: mocks.dispatchWebhook,
}));

vi.mock("@/lib/storage", () => ({
  storage: {
    list: mocks.storageList,
    delete: vi.fn(),
    save: vi.fn(),
    read: vi.fn(),
  },
}));

vi.mock("@/lib/updates", () => ({
  runUpdateCheck: mocks.runUpdateCheck,
  UPDATE_CHECK_INTERVAL_MS: 24 * 60 * 60 * 1000,
}));

vi.mock("@/lib/settings", () => ({
  getEmailSettings: vi.fn(async () => mocks.emailSettings),
  getAssessmentSettings: vi.fn(async () => ({
    reminderOffsetDays: [7, 1],
    escalationAfterDays: 3,
    defaultDueInDays: 21,
  })),
  getAuditRetention: vi.fn(async () => 0),
  getEmailLogRetention: vi.fn(async () => 0),
  getAppearanceSettings: vi.fn(async () => ({
    primaryHex: "",
    secondaryHex: "",
    logoKey: "",
    borderRadius: 10,
    pageWidth: "constrained",
  })),
  getBoardPackSettings: vi.fn(async () => ({
    enabled: false,
    recipients: "",
    frequency: "monthly",
    dayOfWeek: 1,
    dayOfMonth: 1,
  })),
  getBoardPackLastSentOn: vi.fn(async () => ""),
  setBoardPackLastSentOn: vi.fn(),
  getOrganizationSettings: vi.fn(async () => ({
    name: "Test Org",
    supportEmail: "",
    defaultLocale: "en",
  })),
  getUpdateSettings: vi.fn(async () => mocks.updateSettings),
}));

import { runScheduledJobs } from "@/lib/cron/run-jobs";
import { prisma } from "@/lib/prisma";

const PREFIX = `Cron Orchestration ${randomUUID()}`;
const NOW = new Date("2030-06-15T12:00:00.000Z");

let originalCronLastRun: { value: unknown } | null = null;

beforeAll(async () => {
  originalCronLastRun = await prisma.appSetting.findUnique({
    where: { key: "cron.lastRun" },
    select: { value: true },
  });
});

beforeEach(() => {
  mocks.sendEmail.mockReset();
  mocks.sendEmail.mockResolvedValue({
    ok: true,
    subject: "Subject",
    notificationLogId: "",
  });
  mocks.sendBoardPackEmail.mockReset();
  mocks.dispatchWebhook.mockReset();
  mocks.dispatchWebhook.mockResolvedValue(undefined);
  mocks.storageList.mockReset();
  mocks.storageList.mockResolvedValue([]);
  mocks.runUpdateCheck.mockReset();
  mocks.runUpdateCheck.mockResolvedValue({});
  mocks.emailSettings.smtpHost = "";
  mocks.updateSettings.enabled = false;
  mocks.updateSettings.checkedAt = "";
});

async function createFixtures(suffix: string) {
  const vendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor ${suffix}`,
      contactEmail: `cron-${suffix}@example.test`,
    },
  });
  const assessment = await prisma.assessment.create({
    data: {
      vendorId: vendor.id,
      title: `${PREFIX} Assessment ${suffix}`,
      status: "SENT",
      dueDate: new Date("2030-06-01T00:00:00Z"),
    },
  });
  const certification = await prisma.vendorCertification.create({
    data: {
      vendorId: vendor.id,
      name: `Cert ${suffix}`,
      expiresDate: new Date("2030-07-15T00:00:00Z"),
    },
  });
  return { vendor, assessment, certification };
}

async function cleanupFixtures(entityIds: string[], vendorId: string) {
  await prisma.webhookTrigger.deleteMany({
    where: { entityId: { in: entityIds } },
  });
  await prisma.vendor.deleteMany({ where: { id: vendorId } });
}

describe("runScheduledJobs orchestration", () => {
  it("dispatches overdue and certification webhooks without SMTP and dedupes them", async () => {
    const fixtures = await createFixtures("NoSmtp");
    try {
      const first = await runScheduledJobs(NOW);
      expect(first.reminders).toBe(0);
      expect(first.escalations).toBe(0);
      expect(first.expiryNotices).toBe(0);
      expect(mocks.dispatchWebhook).toHaveBeenCalledWith(
        "ASSESSMENT_OVERDUE",
        expect.objectContaining({ assessmentId: fixtures.assessment.id }),
      );
      const overdueTrigger = await prisma.webhookTrigger.findUnique({
        where: {
          event_entityId_windowKey: {
            event: "ASSESSMENT_OVERDUE",
            entityId: fixtures.assessment.id,
            windowKey: "2030-06-01",
          },
        },
      });
      expect(overdueTrigger?.createdAt.toISOString()).toBe(NOW.toISOString());
      expect(mocks.dispatchWebhook).toHaveBeenCalledWith(
        "CERTIFICATION_EXPIRING",
        expect.objectContaining({
          certificationName: "Cert NoSmtp",
        }),
      );
      const callCount = mocks.dispatchWebhook.mock.calls.length;
      expect(callCount).toBeGreaterThanOrEqual(2);

      await runScheduledJobs(NOW);
      expect(mocks.dispatchWebhook.mock.calls.length).toBe(callCount);
    } finally {
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
    }
  });

  it("dispatches webhooks even when escalation and expiry emails fail", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    mocks.sendEmail.mockResolvedValue({
      ok: false,
      subject: "Subject",
      notificationLogId: "--",
    });
    const fixtures = await createFixtures("EmailFail");
    try {
      const result = await runScheduledJobs(NOW);
      expect(result.escalations).toBe(0);
      expect(result.expiryNotices).toBe(0);
      expect(mocks.dispatchWebhook).toHaveBeenCalledWith(
        "ASSESSMENT_OVERDUE",
        expect.objectContaining({ assessmentId: fixtures.assessment.id }),
      );
      expect(mocks.dispatchWebhook).toHaveBeenCalledWith(
        "CERTIFICATION_EXPIRING",
        expect.objectContaining({
          certificationName: "Cert EmailFail",
        }),
      );
    } finally {
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
    }
  });

  it("stores expiry dedupe tags without overwriting the email subject", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    const role = await prisma.role.findFirstOrThrow();
    const ownerEmail = `cron-owner-${randomUUID()}@example.test`;
    const owner = await prisma.user.create({
      data: {
        email: ownerEmail,
        name: "Cron Owner",
        passwordHash: "not-used",
        roleId: role.id,
      },
    });
    const log = await prisma.notificationLog.create({
      data: {
        type: "EXPIRY",
        sentTo: ownerEmail,
        subject: "Expiring soon: Cert ExpirySubject",
        status: "SENT",
      },
    });
    const fixtures = await createFixtures("ExpirySubject");
    await prisma.vendor.update({
      where: { id: fixtures.vendor.id },
      data: { ownerId: owner.id },
    });
    mocks.sendEmail.mockResolvedValue({
      ok: true,
      subject: log.subject,
      notificationLogId: log.id,
    });

    try {
      const firstRun = await runScheduledJobs(NOW);
      expect(firstRun.expiryNotices).toBe(1);
      const updatedLog = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: log.id },
      });
      expect(updatedLog.subject).toBe("Expiring soon: Cert ExpirySubject");
      expect(updatedLog.dedupeKey).toBe(
        `cert:${fixtures.certification.id}:2030-07-15:30d`,
      );

      const secondRun = await runScheduledJobs(NOW);
      expect(secondRun.expiryNotices).toBe(0);
      expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    } finally {
      await prisma.notificationLog.deleteMany({ where: { id: log.id } });
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
      await prisma.user.deleteMany({ where: { id: owner.id } });
    }
  });

  it("skips reminders when the portal link cannot be decrypted", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    const fixtures = await createFixtures("ReminderNoToken");
    await prisma.assessment.update({
      where: { id: fixtures.assessment.id },
      data: {
        dueDate: new Date("2030-06-22T00:00:00.000Z"),
        accessToken: null,
      },
    });
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const result = await runScheduledJobs(NOW);
      expect(result.reminders).toBe(0);
      expect(mocks.sendEmail).not.toHaveBeenCalled();
      expect(consoleWarn).toHaveBeenCalledWith(
        expect.stringContaining("skipping reminder"),
      );
    } finally {
      consoleWarn.mockRestore();
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
    }
  });

  it("escalates an assessment exactly on the threshold day", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    const role = await prisma.role.findFirstOrThrow();
    const reviewerEmail = `cron-reviewer-${randomUUID()}@example.test`;
    const reviewer = await prisma.user.create({
      data: {
        email: reviewerEmail,
        name: "Cron Reviewer",
        passwordHash: "not-used",
        roleId: role.id,
      },
    });
    const fixtures = await createFixtures("EscalationBoundary");
    await prisma.assessment.update({
      where: { id: fixtures.assessment.id },
      data: {
        dueDate: new Date("2030-06-12T00:00:00.000Z"),
        reviewerId: reviewer.id,
      },
    });

    try {
      const result = await runScheduledJobs(NOW);
      expect(result.escalations).toBe(1);
      expect(mocks.sendEmail).toHaveBeenCalledWith(
        reviewerEmail,
        "escalation",
        expect.objectContaining({
          assessmentTitle: expect.stringContaining("EscalationBoundary"),
        }),
        expect.objectContaining({ assessmentId: fixtures.assessment.id }),
      );
      const dedupeRecord = await prisma.notificationDedupe.findUnique({
        where: {
          assessmentId_type_sentTo_dedupeKey: {
            assessmentId: fixtures.assessment.id,
            type: "ESCALATION",
            sentTo: reviewerEmail,
            dedupeKey: "",
          },
        },
      });
      expect(dedupeRecord?.status).toBe("SENT");
    } finally {
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
      await prisma.user.deleteMany({ where: { id: reviewer.id } });
    }
  });

  it("retries a failed escalation and updates its dedupe record to sent", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    const role = await prisma.role.findFirstOrThrow();
    const reviewerEmail = `cron-escalation-retry-${randomUUID()}@example.test`;
    const reviewer = await prisma.user.create({
      data: {
        email: reviewerEmail,
        name: "Cron Retry Reviewer",
        passwordHash: "not-used",
        roleId: role.id,
      },
    });
    const fixtures = await createFixtures("EscalationRetry");
    await prisma.assessment.update({
      where: { id: fixtures.assessment.id },
      data: {
        dueDate: new Date("2030-06-12T00:00:00.000Z"),
        reviewerId: reviewer.id,
      },
    });
    mocks.sendEmail.mockResolvedValueOnce({
      ok: false,
      subject: "Subject",
      notificationLogId: "",
    });

    try {
      const failedRun = await runScheduledJobs(NOW);
      expect(failedRun.escalations).toBe(0);
      const failedRecord = await prisma.notificationDedupe.findUniqueOrThrow({
        where: {
          assessmentId_type_sentTo_dedupeKey: {
            assessmentId: fixtures.assessment.id,
            type: "ESCALATION",
            sentTo: reviewerEmail,
            dedupeKey: "",
          },
        },
      });
      expect(failedRecord.status).toBe("FAILED");

      mocks.sendEmail.mockResolvedValueOnce({
        ok: true,
        subject: "Subject",
        notificationLogId: "",
      });
      const retryRun = await runScheduledJobs(NOW);
      expect(retryRun.escalations).toBe(1);
      expect(mocks.sendEmail).toHaveBeenCalledTimes(2);
      const sentRecord = await prisma.notificationDedupe.findUniqueOrThrow({
        where: {
          assessmentId_type_sentTo_dedupeKey: {
            assessmentId: fixtures.assessment.id,
            type: "ESCALATION",
            sentTo: reviewerEmail,
            dedupeKey: "",
          },
        },
      });
      expect(sentRecord.status).toBe("SENT");

      const duplicateRun = await runScheduledJobs(NOW);
      expect(duplicateRun.escalations).toBe(0);
      expect(mocks.sendEmail).toHaveBeenCalledTimes(2);
    } finally {
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
      await prisma.user.deleteMany({ where: { id: reviewer.id } });
    }
  });

  it("tags failed reminder logs with their dedupe window", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    const fixtures = await createFixtures("ReminderFailureTag");
    await prisma.assessment.update({
      where: { id: fixtures.assessment.id },
      data: {
        dueDate: new Date("2030-06-22T00:00:00.000Z"),
        accessToken: "cron-reminder-token",
      },
    });
    const attemptLog = await prisma.notificationLog.create({
      data: {
        assessmentId: fixtures.assessment.id,
        type: "REMINDER",
        sentTo: fixtures.vendor.contactEmail,
        subject: "Reminder",
        status: "FAILED",
        errorMessage: "SMTP failed",
      },
    });
    mocks.sendEmail.mockResolvedValue({
      ok: false,
      subject: "Reminder",
      notificationLogId: attemptLog.id,
    });
    try {
      const result = await runScheduledJobs(NOW);
      expect(result.reminders).toBe(0);
      const updatedLog = await prisma.notificationLog.findUniqueOrThrow({
        where: { id: attemptLog.id },
      });
      expect(updatedLog.dedupeKey).toBe("7d");
    } finally {
      await prisma.notificationLog.deleteMany({
        where: { id: attemptLog.id },
      });
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
    }
  });

  it("completes the scheduler run and logs when webhook dispatch rejects", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.dispatchWebhook.mockRejectedValue(
      new Error("webhook transport failed"),
    );
    const fixtures = await createFixtures("DispatchReject");
    try {
      const result = await runScheduledJobs(NOW);
      await new Promise<void>((resolve) => setImmediate(resolve));

      expect(result).toBeDefined();
      expect(consoleError).toHaveBeenCalledWith(
        "Failed to dispatch ASSESSMENT_OVERDUE webhook:",
        "webhook transport failed",
      );
      expect(consoleError).toHaveBeenCalledWith(
        "Failed to dispatch CERTIFICATION_EXPIRING webhook:",
        "webhook transport failed",
      );
    } finally {
      consoleError.mockRestore();
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
    }
  });

  it("isolates failing maintenance jobs and still records cron.lastRun", async () => {
    mocks.storageList.mockRejectedValue(new Error("storage unavailable"));
    mocks.updateSettings.enabled = true;
    mocks.runUpdateCheck.mockRejectedValue(new Error("update check failed"));
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      await expect(runScheduledJobs(NOW)).resolves.toBeDefined();
      const lastRun = await prisma.appSetting.findUnique({
        where: { key: "cron.lastRun" },
      });
      expect(lastRun?.value).toBe(NOW.toISOString());
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining("orphan file sweep job failed"),
        "storage unavailable",
      );
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining("update check job failed"),
        "update check failed",
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});

afterAll(async () => {
  if (originalCronLastRun) {
    await prisma.appSetting.update({
      where: { key: "cron.lastRun" },
      data: { value: originalCronLastRun.value as never },
    });
  } else {
    await prisma.appSetting.deleteMany({ where: { key: "cron.lastRun" } });
  }
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});
