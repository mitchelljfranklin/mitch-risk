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
  storageDelete: vi.fn(),
  runUpdateCheck: vi.fn(),
  retryPendingScoringRescore: vi.fn(),
  generatePortfolioPdfForLocale: vi.fn(),
  emailSettings: { smtpHost: "" },
  boardPackSettings: {
    enabled: false,
    recipients: "",
    frequency: "monthly",
    dayOfWeek: 1,
    dayOfMonth: 1,
  },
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
    delete: mocks.storageDelete,
    save: vi.fn(),
    read: vi.fn(),
  },
}));

vi.mock("@/lib/portfolio-report", () => ({
  generatePortfolioPdfForLocale: mocks.generatePortfolioPdfForLocale,
}));

vi.mock("@/lib/updates", () => ({
  runUpdateCheck: mocks.runUpdateCheck,
  UPDATE_CHECK_INTERVAL_MS: 24 * 60 * 60 * 1000,
}));

vi.mock("@/lib/scoring-recovery", () => ({
  retryPendingScoringRescore: mocks.retryPendingScoringRescore,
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
  getBoardPackSettings: vi.fn(async () => mocks.boardPackSettings),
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
import {
  isSchedulerHealthy,
  parseSchedulerFailureSummary,
  schedulerFailuresForRun,
} from "@/lib/scheduler-status";

const PREFIX = `Cron Orchestration ${randomUUID()}`;
const NOW = new Date("2030-06-15T12:00:00.000Z");

let originalCronLastRun: { value: unknown } | null = null;
let originalCronLastFailures: { value: unknown } | null = null;

beforeAll(async () => {
  [originalCronLastRun, originalCronLastFailures] = await Promise.all([
    prisma.appSetting.findUnique({
      where: { key: "cron.lastRun" },
      select: { value: true },
    }),
    prisma.appSetting.findUnique({
      where: { key: "cron.lastFailures" },
      select: { value: true },
    }),
  ]);
});

beforeEach(() => {
  mocks.sendEmail.mockReset();
  mocks.sendEmail.mockResolvedValue({
    ok: true,
    subject: "Subject",
    notificationLogId: "",
  });
  mocks.sendBoardPackEmail.mockReset();
  mocks.sendBoardPackEmail.mockResolvedValue({
    ok: true,
    subject: "Board pack",
    notificationLogId: "log-bp",
  });
  mocks.dispatchWebhook.mockReset();
  mocks.dispatchWebhook.mockResolvedValue({
    attempted: 0,
    delivered: 0,
    failed: 0,
    firstError: null,
  });
  mocks.storageList.mockReset();
  mocks.storageList.mockResolvedValue([]);
  mocks.storageDelete.mockReset();
  mocks.storageDelete.mockResolvedValue(undefined);
  mocks.runUpdateCheck.mockReset();
  mocks.runUpdateCheck.mockResolvedValue({});
  mocks.retryPendingScoringRescore.mockReset();
  mocks.retryPendingScoringRescore.mockResolvedValue({ status: "idle" });
  mocks.generatePortfolioPdfForLocale.mockReset();
  mocks.generatePortfolioPdfForLocale.mockResolvedValue(Buffer.from("%PDF"));
  mocks.emailSettings.smtpHost = "";
  mocks.boardPackSettings = {
    enabled: false,
    recipients: "",
    frequency: "monthly",
    dayOfWeek: 1,
    dayOfMonth: 1,
  };
  mocks.updateSettings.enabled = false;
  mocks.updateSettings.checkedAt = "";
});

async function expectDegradedPersistedFailures(
  expected: { job: string; message: string | RegExp }[],
) {
  const [lastRunRow, failuresRow] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: "cron.lastRun" } }),
    prisma.appSetting.findUnique({ where: { key: "cron.lastFailures" } }),
  ]);
  const lastRun =
    lastRunRow && typeof lastRunRow.value === "string"
      ? lastRunRow.value
      : null;
  const summary = parseSchedulerFailureSummary(failuresRow?.value);
  expect(lastRun).toBe(NOW.toISOString());
  expect(summary?.runAt).toBe(NOW.toISOString());
  expect(summary?.failures).toHaveLength(expected.length);
  expected.forEach((entry, index) => {
    expect(summary?.failures[index]?.job).toBe(entry.job);
    if (typeof entry.message === "string") {
      expect(summary?.failures[index]?.message).toBe(entry.message);
    } else {
      expect(summary?.failures[index]?.message).toMatch(entry.message);
    }
  });
  const failures = schedulerFailuresForRun(summary, lastRun);
  expect(isSchedulerHealthy(true, lastRun, NOW.getTime(), failures)).toBe(
    false,
  );
}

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

  it("passes expiry dedupe tags into the mailer without post-send updates", async () => {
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
    const fixtures = await createFixtures("ExpirySubject");
    await prisma.vendor.update({
      where: { id: fixtures.vendor.id },
      data: { ownerId: owner.id },
    });
    mocks.sendEmail.mockImplementation(
      async (
        to: string,
        templateType: string,
        _tokens: Record<string, string>,
        options?: { dedupeKey?: string },
      ) => {
        const log = await prisma.notificationLog.create({
          data: {
            type: templateType.toUpperCase(),
            sentTo: to,
            subject: "Expiring soon: Cert ExpirySubject",
            status: "SENT",
            dedupeKey: options?.dedupeKey ?? null,
          },
        });
        return {
          ok: true,
          subject: log.subject,
          notificationLogId: log.id,
        };
      },
    );

    try {
      const firstRun = await runScheduledJobs(NOW);
      expect(firstRun.expiryNotices).toBe(1);
      expect(mocks.sendEmail).toHaveBeenCalledWith(
        ownerEmail,
        "expiry",
        expect.objectContaining({
          vendorName: `${PREFIX} Vendor ExpirySubject`,
        }),
        {
          dedupeKey: `cert:${fixtures.certification.id}:2030-07-15:30d`,
          reserveDedupe: true,
        },
      );
      const createdLog = await prisma.notificationLog.findFirstOrThrow({
        where: {
          type: "EXPIRY",
          sentTo: ownerEmail,
          dedupeKey: `cert:${fixtures.certification.id}:2030-07-15:30d`,
        },
      });
      expect(createdLog.subject).toBe("Expiring soon: Cert ExpirySubject");

      const secondRun = await runScheduledJobs(NOW);
      expect(secondRun.expiryNotices).toBe(0);
      expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    } finally {
      await prisma.notificationLog.deleteMany({
        where: { sentTo: ownerEmail },
      });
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

  it("records a failed escalation without retrying it on the next tick", async () => {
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
      expect(failedRun.failures).toEqual([
        {
          job: "escalations",
          message: "1 escalation email(s) failed to send",
        },
      ]);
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
      const nextTickRun = await runScheduledJobs(NOW);
      expect(nextTickRun.escalations).toBe(0);
      expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
      const unchangedRecord = await prisma.notificationDedupe.findUniqueOrThrow(
        {
          where: {
            assessmentId_type_sentTo_dedupeKey: {
              assessmentId: fixtures.assessment.id,
              type: "ESCALATION",
              sentTo: reviewerEmail,
              dedupeKey: "",
            },
          },
        },
      );
      expect(unchangedRecord.status).toBe("FAILED");
    } finally {
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
      await prisma.user.deleteMany({ where: { id: reviewer.id } });
    }
  });

  it("passes the reminder dedupe window into the mailer for failed and sent logs", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    const fixtures = await createFixtures("ReminderFailureTag");
    await prisma.assessment.update({
      where: { id: fixtures.assessment.id },
      data: {
        dueDate: new Date("2030-06-22T00:00:00.000Z"),
        accessToken: "cron-reminder-token",
      },
    });
    mocks.sendEmail.mockImplementation(
      async (
        to: string,
        _templateType: string,
        _tokens: Record<string, string>,
        options?: { assessmentId?: string; dedupeKey?: string },
      ) => {
        const log = await prisma.notificationLog.create({
          data: {
            assessmentId: options?.assessmentId ?? null,
            type: "REMINDER",
            sentTo: to,
            subject: "Reminder",
            status: "FAILED",
            errorMessage: "SMTP failed",
            dedupeKey: options?.dedupeKey ?? null,
          },
        });
        return { ok: false, subject: "Reminder", notificationLogId: log.id };
      },
    );
    try {
      const result = await runScheduledJobs(NOW);
      expect(result.reminders).toBe(0);
      expect(mocks.sendEmail).toHaveBeenCalledWith(
        fixtures.vendor.contactEmail,
        "reminder",
        expect.objectContaining({
          assessmentTitle: `${PREFIX} Assessment ReminderFailureTag`,
        }),
        {
          assessmentId: fixtures.assessment.id,
          dedupeKey: "7d",
          reserveDedupe: true,
        },
      );
      const logs = await prisma.notificationLog.findMany({
        where: {
          assessmentId: fixtures.assessment.id,
          type: "REMINDER",
        },
      });
      expect(logs).toHaveLength(1);
      expect(logs[0]?.dedupeKey).toBe("7d");
    } finally {
      await prisma.notificationLog.deleteMany({
        where: { assessmentId: fixtures.assessment.id },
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
      expect(result.failures).toEqual(
        expect.arrayContaining([
          {
            job: "assessment overdue webhooks",
            message:
              "1 overdue webhook dispatch(es) failed: webhook transport failed",
          },
          {
            job: "expiry notices",
            message:
              "1 certification webhook dispatch(es) failed: webhook transport failed",
          },
        ]),
      );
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

  it("records non-throwing webhook delivery failures in the result and persisted health summary", async () => {
    mocks.dispatchWebhook.mockResolvedValue({
      attempted: 1,
      delivered: 0,
      failed: 1,
      firstError: "webhook transport failed (network)",
    });
    const fixtures = await createFixtures("DispatchResult");
    try {
      const result = await runScheduledJobs(NOW);

      expect(result.failures).toEqual([
        {
          job: "assessment overdue webhooks",
          message:
            "1 overdue webhook dispatch(es) failed: webhook transport failed (network)",
        },
        {
          job: "expiry notices",
          message:
            "1 certification webhook dispatch(es) failed: webhook transport failed (network)",
        },
      ]);
      await expectDegradedPersistedFailures(result.failures!);
    } finally {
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
    mocks.retryPendingScoringRescore.mockRejectedValue(
      new Error("rescore failed"),
    );
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const result = await runScheduledJobs(NOW);
      expect(result).toBeDefined();
      expect(result.rescoredAssessments).toBeUndefined();
      expect(result.failures).toEqual([
        {
          job: "pending scoring rescore",
          message: "rescore failed",
        },
        {
          job: "orphan file sweep",
          message: "storage unavailable",
        },
        {
          job: "update check",
          message: "update check failed",
        },
      ]);
      const lastRun = await prisma.appSetting.findUnique({
        where: { key: "cron.lastRun" },
      });
      expect(lastRun?.value).toBe(NOW.toISOString());
      const lastFailures = await prisma.appSetting.findUnique({
        where: { key: "cron.lastFailures" },
      });
      expect(lastFailures?.value).toEqual({
        runAt: NOW.toISOString(),
        failures: result.failures,
      });
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining("pending scoring rescore job failed"),
        "rescore failed",
      );
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining("orphan file sweep job failed"),
        "storage unavailable",
      );
      expect(mocks.runUpdateCheck).toHaveBeenCalledWith({
        shouldContinue: expect.any(Function),
      });
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining("update check job failed"),
        "update check failed",
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("clears persisted job failures after a successful run", async () => {
    mocks.storageList.mockRejectedValueOnce(new Error("storage unavailable"));
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const failed = await runScheduledJobs(NOW);
      expect(failed.failures).toEqual([
        { job: "orphan file sweep", message: "storage unavailable" },
      ]);
      const afterFailure = await prisma.appSetting.findUniqueOrThrow({
        where: { key: "cron.lastFailures" },
      });
      expect(afterFailure.value).toEqual({
        runAt: NOW.toISOString(),
        failures: failed.failures,
      });

      const succeeded = await runScheduledJobs(NOW);
      expect(succeeded.failures).toBeUndefined();
      const afterSuccess = await prisma.appSetting.findUniqueOrThrow({
        where: { key: "cron.lastFailures" },
      });
      expect(afterSuccess.value).toEqual({
        runAt: NOW.toISOString(),
        failures: [],
      });
    } finally {
      consoleError.mockRestore();
    }
  });

  it("records reminder email failures in the result and persisted health summary", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    mocks.sendEmail.mockResolvedValue({
      ok: false,
      subject: "Reminder",
      notificationLogId: "",
    });
    const fixtures = await createFixtures("ReminderJobFailure");
    await prisma.assessment.update({
      where: { id: fixtures.assessment.id },
      data: {
        dueDate: new Date("2030-06-22T00:00:00.000Z"),
        accessToken: "cron-reminder-token",
      },
    });
    try {
      const result = await runScheduledJobs(NOW);
      expect(result.reminders).toBe(0);
      expect(result.failures).toEqual([
        { job: "reminders", message: "1 reminder email(s) failed to send" },
      ]);
      await expectDegradedPersistedFailures(result.failures!);
    } finally {
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
    }
  });

  it("records expiry email failures in the result and persisted health summary", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    mocks.sendEmail.mockResolvedValue({
      ok: false,
      subject: "Expiry",
      notificationLogId: "",
    });
    const role = await prisma.role.findFirstOrThrow();
    const ownerEmail = `cron-expiry-failure-${randomUUID()}@example.test`;
    const owner = await prisma.user.create({
      data: {
        email: ownerEmail,
        name: "Cron Expiry Owner",
        passwordHash: "not-used",
        roleId: role.id,
      },
    });
    const fixtures = await createFixtures("ExpiryFailure");
    await prisma.vendor.update({
      where: { id: fixtures.vendor.id },
      data: { ownerId: owner.id },
    });
    try {
      const result = await runScheduledJobs(NOW);
      expect(result.expiryNotices).toBe(0);
      expect(result.failures).toEqual([
        {
          job: "expiry notices",
          message: "1 expiry notice email(s) failed to send",
        },
      ]);
      await expectDegradedPersistedFailures(result.failures!);
    } finally {
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
      await prisma.user.deleteMany({ where: { id: owner.id } });
    }
  });

  it("records board pack email failures in the result and persisted health summary", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    mocks.boardPackSettings = {
      enabled: true,
      recipients: "board@example.test",
      frequency: "monthly",
      dayOfWeek: 1,
      dayOfMonth: 15,
    };
    mocks.sendBoardPackEmail.mockResolvedValue({
      ok: false,
      subject: "Board pack",
      notificationLogId: "",
    });

    const result = await runScheduledJobs(NOW);

    expect(result.failures).toEqual([
      { job: "board pack", message: "1 board pack email(s) failed to send" },
    ]);
    await expectDegradedPersistedFailures(result.failures!);
  });

  it("records orphan file deletion failures in the result and persisted health summary", async () => {
    mocks.storageList.mockResolvedValue([
      {
        key: "mitch-risk/cron-delete-fail.txt",
        modifiedAt: new Date("2030-06-15T09:00:00.000Z"),
      },
    ]);
    mocks.storageDelete.mockRejectedValueOnce(new Error("delete failed"));

    const result = await runScheduledJobs(NOW);

    expect(result.failures).toEqual([
      {
        job: "orphan file sweep",
        message: "1 orphaned file(s) could not be deleted: delete failed",
      },
    ]);
    await expectDegradedPersistedFailures(result.failures!);
  });

  it("records non-throwing update check failures in the result and persisted health summary", async () => {
    mocks.updateSettings.enabled = true;
    mocks.runUpdateCheck.mockResolvedValueOnce({
      lastError: "Unable to check for updates.",
    });

    const result = await runScheduledJobs(NOW);

    expect(result.updateChecked).toBe(true);
    expect(result.failures).toEqual([
      {
        job: "update check",
        message: "Unable to check for updates.",
      },
    ]);
    await expectDegradedPersistedFailures(result.failures!);
  });

  it("forwards the lease guard to pending scoring rescore and ignores aborted results", async () => {
    mocks.retryPendingScoringRescore.mockImplementationOnce(
      async (options?: { shouldContinue?: () => boolean }) => {
        expect(options?.shouldContinue?.()).toBe(true);
        return { status: "aborted" };
      },
    );

    const result = await runScheduledJobs(NOW);

    expect(mocks.retryPendingScoringRescore).toHaveBeenCalledWith({
      shouldContinue: expect.any(Function),
    });
    expect(result.rescoredAssessments).toBeUndefined();
  });

  it("aborts remaining side-effecting jobs when the lease guard turns false", async () => {
    mocks.emailSettings.smtpHost = "smtp.example.test";
    const fixtures = await createFixtures("LeaseLost");
    await prisma.assessment.update({
      where: { id: fixtures.assessment.id },
      data: {
        dueDate: new Date("2030-06-22T00:00:00.000Z"),
        accessToken: "cron-lease-token",
      },
    });
    const beforeLastRun = await prisma.appSetting.findUnique({
      where: { key: "cron.lastRun" },
      select: { value: true },
    });
    let checks = 0;
    try {
      const result = await runScheduledJobs(NOW, {
        shouldContinue: () => {
          checks += 1;
          return checks <= 2;
        },
      });
      expect(result).toEqual({
        reminders: 0,
        escalations: 0,
        recurrences: 0,
        expiryNotices: 0,
      });
      expect(mocks.sendEmail).not.toHaveBeenCalled();
      expect(mocks.dispatchWebhook).not.toHaveBeenCalled();
      expect(
        await prisma.appSetting.findUnique({
          where: { key: "cron.lastRun" },
          select: { value: true },
        }),
      ).toEqual(beforeLastRun);
    } finally {
      await cleanupFixtures(
        [fixtures.assessment.id, fixtures.certification.id],
        fixtures.vendor.id,
      );
    }
  });

  it("retries a pending scoring rescore and reports the rescored count", async () => {
    mocks.retryPendingScoringRescore.mockResolvedValue({
      status: "retried",
      rescoredAssessments: 2,
      pending: false,
    });

    const result = await runScheduledJobs(NOW);

    expect(mocks.retryPendingScoringRescore).toHaveBeenCalledTimes(1);
    expect(result.rescoredAssessments).toBe(2);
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
  if (originalCronLastFailures) {
    await prisma.appSetting.update({
      where: { key: "cron.lastFailures" },
      data: { value: originalCronLastFailures.value as never },
    });
  } else {
    await prisma.appSetting.deleteMany({ where: { key: "cron.lastFailures" } });
  }
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});
