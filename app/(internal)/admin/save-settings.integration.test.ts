import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn().mockResolvedValue({
    id: "test-admin",
    permissions: ["settings:manage", "assessments:view", "vendors:view"],
  }),
  getCurrentUser: vi.fn().mockResolvedValue(null),
}));

// Server actions request translations from the Next request context. These
// tests invoke the actions directly, outside a request, so return a pass-through
// translator; the assertions here cover settings isolation, not message text.
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

import { getCurrentUser, requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getAssessmentSettings,
  getAuditRetention,
  getBoardPackSettings,
  getCronSettings,
  getEmailLogRetention,
  getFileSettings,
  updateAssessmentSettings,
  updateAuditRetention,
  updateBoardPackSettings,
  updateCronSettings,
  updateFileSettings,
} from "@/lib/settings";
import {
  saveAuditRetentionSettings,
  saveEmailLogRetentionSettings,
  retryEmailSendAction,
  saveRateLimitSettings,
  saveSchedulingSettings,
  saveSignInSecuritySettings,
  saveUploadSettings,
} from "./actions";
import { MAX_UPLOAD_MB } from "@/lib/upload-limits";

// Snapshot the whole settings table once and restore it before every test.
// This suite must be safe to point at ANY database (including a populated
// dev instance): a bare deleteMany({}) here previously wiped live SMTP,
// branding, scoring and storage config when tests ran against dev.
type AppSettingSnapshot = {
  id: string;
  category: string;
  key: string;
  value: unknown;
  isSecret: boolean;
};

let settingsSnapshot: AppSettingSnapshot[] = [];

async function restoreSettingsFromSnapshot(): Promise<void> {
  await prisma.$transaction([
    prisma.appSetting.deleteMany({}),
    prisma.appSetting.createMany({
      data: settingsSnapshot.map((setting) => ({
        id: setting.id,
        category: setting.category,
        key: setting.key,
        // Json columns reject undefined; the snapshot only holds real values.
        value: setting.value as never,
        isSecret: setting.isSecret,
      })),
    }),
  ]);
}

beforeAll(async () => {
  settingsSnapshot = await prisma.appSetting.findMany({
    select: {
      id: true,
      category: true,
      key: true,
      value: true,
      isSecret: true,
    },
  });
});

beforeEach(async () => {
  await restoreSettingsFromSnapshot();
});

afterAll(async () => {
  await restoreSettingsFromSnapshot();
  await prisma.$disconnect();
});

function schedulingFormData(): FormData {
  const formData = new FormData();
  formData.set("reminderDays", "2");
  formData.set("escalationDays", "5");
  formData.set("defaultDueDays", "30");
  formData.set("internalSchedulerEnabled", "on");
  return formData;
}

function signInSecurityFormData(): FormData {
  const formData = new FormData();
  formData.set("loginRateLimit", "8");
  formData.set("sessionTimeoutMinutes", "25");
  return formData;
}

function rateLimitsFormData(): FormData {
  const formData = new FormData();
  formData.set("portalPageLoadsPerMin", "31");
  formData.set("portalUploadsPerMin", "11");
  formData.set("portalSubmitPerMin", "6");
  formData.set("portalCommentPerMin", "9");
  formData.set("portalPasswordAttemptsPerMin", "7");
  formData.set("passwordResetPerMin", "2");
  formData.set("breakGlassPerMin", "12");
  return formData;
}

function uploadsFormData(): FormData {
  const formData = new FormData();
  formData.set("maxUploadMb", "15");
  formData.append("allowedExtensions", "png");
  formData.append("allowedExtensions", "zip");
  return formData;
}

function auditRetentionFormData(): FormData {
  const formData = new FormData();
  formData.set("auditRetention", "21");
  return formData;
}

function emailLogRetentionFormData(): FormData {
  const formData = new FormData();
  formData.set("emailLogRetention", "10");
  return formData;
}

// Seed every split-action-owned value with a distinctive baseline so each
// test can prove its action touches ONLY its own fields.
async function seedDistinctiveBaselines(): Promise<void> {
  await updateAuditRetention(45);
  await updateFileSettings({
    maxUploadMb: 33,
    allowedExtensions: ["png", "docx"],
  });
  await updateAssessmentSettings({
    loginRateLimitPerMin: 33,
    sessionTimeoutMinutes: 55,
    emailLogRetentionDays: 18,
    portalPageLoadsPerMin: 41,
    portalUploadsPerMin: 42,
    portalSubmitPerMin: 43,
    portalCommentPerMin: 44,
    portalPasswordAttemptsPerMin: 45,
    passwordResetPerMin: 46,
    breakGlassPerMin: 47,
    reminderOffsetDays: [9],
    escalationAfterDays: 6,
    defaultDueInDays: 40,
  });
  await updateCronSettings({ internalSchedulerEnabled: false });
  await updateBoardPackSettings({
    enabled: false,
    recipients: "baseline@example.test",
    frequency: "monthly",
    dayOfWeek: 5,
    dayOfMonth: 9,
  });
}

function boardPackSchedulingFormData(): FormData {
  const formData = schedulingFormData();
  formData.set("boardPackConfigured", "1");
  formData.set("boardPackEnabled", "on");
  formData.set(
    "boardPackRecipients",
    "alpha@example.test; beta@example.test, alpha@example.test",
  );
  formData.set("boardPackFrequency", "weekly");
  formData.set("boardPackDayOfWeek", "3");
  formData.set("boardPackDayOfMonth", "15");
  return formData;
}

describe("settings save isolation (integration)", () => {
  it("saving scheduling leaves every other admin setting untouched", async () => {
    await seedDistinctiveBaselines();

    const result = await saveSchedulingSettings(
      undefined,
      schedulingFormData(),
    );

    expect(result?.ok).toBe(true);

    const cron = await getCronSettings();
    expect(cron.internalSchedulerEnabled).toBe(true);

    const assessment = await getAssessmentSettings();
    expect(assessment.reminderOffsetDays).toEqual([2]);
    expect(assessment.escalationAfterDays).toBe(5);
    expect(assessment.defaultDueInDays).toBe(30);
    // Other owners' values survive.
    expect(assessment.loginRateLimitPerMin).toBe(33);
    expect(assessment.sessionTimeoutMinutes).toBe(55);
    expect(assessment.emailLogRetentionDays).toBe(18);
    expect(assessment.portalPageLoadsPerMin).toBe(41);
    expect(assessment.passwordResetPerMin).toBe(46);
    expect(assessment.breakGlassPerMin).toBe(47);

    expect(await getAuditRetention()).toBe(45);
    const files = await getFileSettings();
    expect(files.maxUploadMb).toBe(33);
    expect(files.allowedExtensions).toEqual(["png", "docx"]);

    // The legacy scheduling payload does not include board-pack fields, so the
    // board-pack configuration must be preserved untouched.
    const boardPack = await getBoardPackSettings();
    expect(boardPack.enabled).toBe(false);
    expect(boardPack.recipients).toBe("baseline@example.test");
    expect(boardPack.frequency).toBe("monthly");
  });

  it("saves and validates scheduled board pack settings", async () => {
    await seedDistinctiveBaselines();

    const result = await saveSchedulingSettings(
      undefined,
      boardPackSchedulingFormData(),
    );
    expect(result?.ok).toBe(true);

    const boardPack = await getBoardPackSettings();
    expect(boardPack).toEqual({
      enabled: true,
      recipients: "alpha@example.test, beta@example.test",
      frequency: "weekly",
      dayOfWeek: 3,
      dayOfMonth: 15,
    });

    const invalidRecipients = boardPackSchedulingFormData();
    invalidRecipients.set("boardPackRecipients", "not-an-email");
    const invalidResult = await saveSchedulingSettings(
      undefined,
      invalidRecipients,
    );
    expect(invalidResult?.ok).toBe(false);
    expect((await getBoardPackSettings()).recipients).toBe(
      "alpha@example.test, beta@example.test",
    );

    const missingRecipients = boardPackSchedulingFormData();
    missingRecipients.set("boardPackRecipients", " ");
    const missingResult = await saveSchedulingSettings(
      undefined,
      missingRecipients,
    );
    expect(missingResult?.ok).toBe(false);

    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: "settings-only-admin",
      permissions: ["settings:manage"],
    } as never);
    const deniedResult = await saveSchedulingSettings(
      undefined,
      boardPackSchedulingFormData(),
    );
    expect(deniedResult?.ok).toBe(false);
    expect((await getBoardPackSettings()).recipients).toBe(
      "alpha@example.test, beta@example.test",
    );

    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: "assessments-admin-without-vendors",
      permissions: ["settings:manage", "assessments:view"],
    } as never);
    const missingVendorsResult = await saveSchedulingSettings(
      undefined,
      boardPackSchedulingFormData(),
    );
    expect(missingVendorsResult?.ok).toBe(false);
    expect((await getBoardPackSettings()).recipients).toBe(
      "alpha@example.test, beta@example.test",
    );
  });

  it("refuses to retry a failed board pack from email tracking", async () => {
    const log = await prisma.notificationLog.create({
      data: {
        type: "BOARD_PACK",
        sentTo: "board@example.test",
        subject: "Board pack",
        status: "FAILED",
      },
      select: { id: true },
    });
    try {
      const formData = new FormData();
      formData.set("logId", log.id);
      const result = await retryEmailSendAction(undefined, formData);
      expect(result?.ok).toBe(false);
    } finally {
      await prisma.notificationLog.deleteMany({ where: { id: log.id } });
    }
  });

  it("saving sign-in security touches only its two fields", async () => {
    await seedDistinctiveBaselines();

    const result = await saveSignInSecuritySettings(
      undefined,
      signInSecurityFormData(),
    );

    expect(result?.ok).toBe(true);

    const assessment = await getAssessmentSettings();
    expect(assessment.loginRateLimitPerMin).toBe(8);
    expect(assessment.sessionTimeoutMinutes).toBe(25);
    // Everything else survives.
    expect(assessment.emailLogRetentionDays).toBe(18);
    expect(assessment.portalPageLoadsPerMin).toBe(41);
    expect(assessment.passwordResetPerMin).toBe(46);
    expect(assessment.reminderOffsetDays).toEqual([9]);
    expect(assessment.escalationAfterDays).toBe(6);
    expect(assessment.defaultDueInDays).toBe(40);
    expect(await getAuditRetention()).toBe(45);
    expect(await getEmailLogRetention()).toBe(18);
    const files = await getFileSettings();
    expect(files.maxUploadMb).toBe(33);
  });

  it("saving rate limits touches only the portal/recovery fields", async () => {
    await seedDistinctiveBaselines();

    const result = await saveRateLimitSettings(undefined, rateLimitsFormData());

    expect(result?.ok).toBe(true);

    const assessment = await getAssessmentSettings();
    expect(assessment.portalPageLoadsPerMin).toBe(31);
    expect(assessment.portalUploadsPerMin).toBe(11);
    expect(assessment.portalSubmitPerMin).toBe(6);
    expect(assessment.portalCommentPerMin).toBe(9);
    expect(assessment.portalPasswordAttemptsPerMin).toBe(7);
    expect(assessment.passwordResetPerMin).toBe(2);
    expect(assessment.breakGlassPerMin).toBe(12);
    // Everything else survives.
    expect(assessment.loginRateLimitPerMin).toBe(33);
    expect(assessment.sessionTimeoutMinutes).toBe(55);
    expect(assessment.emailLogRetentionDays).toBe(18);
    expect(assessment.reminderOffsetDays).toEqual([9]);
    expect(await getAuditRetention()).toBe(45);
    const files = await getFileSettings();
    expect(files.maxUploadMb).toBe(33);
  });

  it("saving upload constraints touches only the file settings", async () => {
    await seedDistinctiveBaselines();

    const result = await saveUploadSettings(undefined, uploadsFormData());

    expect(result?.ok).toBe(true);

    const files = await getFileSettings();
    expect(files.maxUploadMb).toBe(15);
    expect(files.allowedExtensions).toEqual(["png", "zip"]);

    const assessment = await getAssessmentSettings();
    expect(assessment.loginRateLimitPerMin).toBe(33);
    expect(assessment.sessionTimeoutMinutes).toBe(55);
    expect(assessment.portalPageLoadsPerMin).toBe(41);
    expect(await getAuditRetention()).toBe(45);
    expect(await getEmailLogRetention()).toBe(18);
  });

  it("rejects an upload limit above the hard ceiling", async () => {
    await seedDistinctiveBaselines();

    const formData = uploadsFormData();
    formData.set("maxUploadMb", String(MAX_UPLOAD_MB + 1));
    const result = await saveUploadSettings(undefined, formData);

    expect(result?.ok).toBe(false);
    const files = await getFileSettings();
    expect(files.maxUploadMb).toBe(33);
  });

  it("saving audit retention touches only the audit retention", async () => {
    await seedDistinctiveBaselines();

    const result = await saveAuditRetentionSettings(
      undefined,
      auditRetentionFormData(),
    );

    expect(result?.ok).toBe(true);
    expect(await getAuditRetention()).toBe(21);

    const assessment = await getAssessmentSettings();
    expect(assessment.loginRateLimitPerMin).toBe(33);
    expect(assessment.emailLogRetentionDays).toBe(18);
    expect(assessment.portalPageLoadsPerMin).toBe(41);
    const files = await getFileSettings();
    expect(files.maxUploadMb).toBe(33);
  });

  it("saving email log retention touches only the email log retention", async () => {
    await seedDistinctiveBaselines();

    const result = await saveEmailLogRetentionSettings(
      undefined,
      emailLogRetentionFormData(),
    );

    expect(result?.ok).toBe(true);
    expect(await getEmailLogRetention()).toBe(10);

    const assessment = await getAssessmentSettings();
    expect(assessment.loginRateLimitPerMin).toBe(33);
    expect(assessment.sessionTimeoutMinutes).toBe(55);
    expect(assessment.portalPageLoadsPerMin).toBe(41);
    expect(await getAuditRetention()).toBe(45);
  });

  it("records only the changed settings keys in the audit log", async () => {
    await seedDistinctiveBaselines();
    await updateAssessmentSettings({ defaultDueInDays: 30 });
    const user = await prisma.user.findFirst({ select: { id: true } });
    if (!user) throw new Error("no user available for the audit log");
    vi.mocked(getCurrentUser).mockResolvedValue({ id: user.id } as never);

    try {
      const result = await saveSchedulingSettings(
        undefined,
        schedulingFormData(),
      );
      expect(result?.ok).toBe(true);

      const entry = await prisma.auditLog.findFirst({
        where: {
          userId: user.id,
          action: "UPDATE_SETTINGS",
          entityType: "Setting",
          entityId: "scheduling",
        },
        orderBy: { createdAt: "desc" },
      });
      expect(entry?.entityName).toBe("Scheduling");
      expect(entry?.meta).toEqual({
        changes: [
          "internalSchedulerEnabled",
          "reminderOffsetDays",
          "escalationAfterDays",
        ],
      });
      if (entry) {
        await prisma.auditLog.delete({ where: { id: entry.id } });
      }
    } finally {
      vi.mocked(getCurrentUser).mockResolvedValue(null);
    }
  });
});
