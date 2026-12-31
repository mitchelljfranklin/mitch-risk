import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const adminActionMocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: adminActionMocks.revalidatePath,
}));

vi.mock("next/navigation", () => ({
  redirect: adminActionMocks.redirect,
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn().mockResolvedValue({
    id: "test-admin",
    permissions: [
      "settings:manage",
      "security:manage",
      "assessments:view",
      "vendors:view",
    ],
  }),
  getCurrentUser: vi.fn().mockResolvedValue(null),
}));

// Server actions request translations from the Next request context. These
// tests invoke the actions directly, outside a request, so return a pass-through
// translator; the assertions here cover settings isolation, not message text.
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/db/scoring", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/db/scoring")>(
      "@/lib/db/scoring",
    );
  return {
    ...actual,
    rescoreScoredAssessments: vi.fn().mockResolvedValue(rescoreOutcome(0)),
  };
});

import { getCurrentUser, requirePermission } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { rescoreScoredAssessments } from "@/lib/db/scoring";
import { prisma } from "@/lib/prisma";
import {
  getAppearanceSettings,
  getAssessmentSettings,
  getAuditRetention,
  getBoardPackSettings,
  getCronSettings,
  getEmailLogRetention,
  getFileSettings,
  getScoringRescorePending,
  getScoringSettings,
  getSsoSecretConfigured,
  getSsoSettings,
  completeScoringRescore,
  getStorageSettings,
  setScoringRescorePending,
  updateAppearanceSettings,
  updateAssessmentSettings,
  updateAuditRetention,
  updateBoardPackSettings,
  updateCronSettings,
  updateFileSettings,
  updateScoringSettings,
  updateScoringSettingsWithRescoreState,
  updateSsoSettings,
  updateStorageSettings,
} from "@/lib/settings";
import { storage } from "@/lib/storage";
import {
  saveAppearanceSettings,
  saveAuditRetentionSettings,
  saveEmailLogRetentionSettings,
  saveRateLimitSettings,
  saveScoringSettings,
  saveSchedulingSettings,
  saveSignInSecuritySettings,
  saveSsoSettings,
  saveStorageSettings,
  saveUploadSettings,
  retryEmailSendAction,
  retryScoringRescoreAction,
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

const SETTINGS_TEST_USER_EMAIL = "settings-integration@example.test";

function rescoreOutcome(scoredCount: number, completed = true) {
  return {
    scoredCount,
    eligibleCount: completed ? scoredCount : scoredCount + 1,
    completed,
  };
}

let settingsSnapshot: AppSettingSnapshot[] = [];
let settingsTestUserId = "";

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

const PINNED_ENTRA_ISSUER =
  "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0";
const originalEntraIssuer = process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;

beforeAll(async () => {
  process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER = PINNED_ENTRA_ISSUER;
  settingsSnapshot = await prisma.appSetting.findMany({
    select: {
      id: true,
      category: true,
      key: true,
      value: true,
      isSecret: true,
    },
  });

  await prisma.user.deleteMany({
    where: { email: SETTINGS_TEST_USER_EMAIL },
  });
  const role = await prisma.role.findFirstOrThrow({ select: { id: true } });
  const testUser = await prisma.user.create({
    data: {
      name: "Settings Integration User",
      email: SETTINGS_TEST_USER_EMAIL,
      passwordHash: "x",
      roleId: role.id,
    },
    select: { id: true },
  });
  settingsTestUserId = testUser.id;
});

beforeEach(async () => {
  await restoreSettingsFromSnapshot();
  vi.mocked(rescoreScoredAssessments)
    .mockReset()
    .mockResolvedValue(rescoreOutcome(0));
  adminActionMocks.redirect.mockReset();
  adminActionMocks.revalidatePath.mockReset();
});

afterAll(async () => {
  await restoreSettingsFromSnapshot();
  await prisma.user.deleteMany({
    where: { email: SETTINGS_TEST_USER_EMAIL },
  });
  if (originalEntraIssuer === undefined) {
    delete process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
  } else {
    process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER = originalEntraIssuer;
  }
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

    const invalidReminders = schedulingFormData();
    invalidReminders.set("reminderDays", "7, nope");
    const invalidReminderResult = await saveSchedulingSettings(
      undefined,
      invalidReminders,
    );
    expect(invalidReminderResult?.ok).toBe(false);
    expect(invalidReminderResult?.field).toBe("reminderDays");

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

  it("rejects scheduling day values above the configured maximum", async () => {
    await seedDistinctiveBaselines();
    for (const [field, value, expectedField] of [
      ["escalationDays", "3651", "escalationDays"],
      ["defaultDueDays", "3651", "defaultDueDays"],
      ["reminderDays", "3651", "reminderDays"],
    ] as const) {
      const formData = schedulingFormData();
      formData.set(field, value);
      const result = await saveSchedulingSettings(undefined, formData);
      expect(result).toMatchObject({ ok: false, field: expectedField });
    }
  });

  it("returns normalized reminder offsets after saving an empty reminder list", async () => {
    await seedDistinctiveBaselines();
    const formData = schedulingFormData();
    formData.set("reminderDays", "");
    const result = await saveSchedulingSettings(undefined, formData);
    expect(result).toEqual({
      ok: true,
      message: "success",
      reminderOffsetDays: [7, 1],
    });
    expect((await getAssessmentSettings()).reminderOffsetDays).toEqual([7, 1]);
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

    const monthEnd = boardPackSchedulingFormData();
    monthEnd.set("boardPackFrequency", "monthly");
    monthEnd.set("boardPackDayOfMonth", "31");
    const monthEndResult = await saveSchedulingSettings(undefined, monthEnd);
    expect(monthEndResult?.ok).toBe(true);
    expect((await getBoardPackSettings()).dayOfMonth).toBe(31);

    const invalidDay = boardPackSchedulingFormData();
    invalidDay.set("boardPackFrequency", "monthly");
    invalidDay.set("boardPackDayOfMonth", "32");
    const invalidDayResult = await saveSchedulingSettings(
      undefined,
      invalidDay,
    );
    expect(invalidDayResult).toMatchObject({
      ok: false,
      field: "boardPackDayOfMonth",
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
      id: "settings-admin-without-portfolio-view",
      permissions: ["settings:manage", "security:manage"],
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

  it("resets appearance to defaults and removes the uploaded logo", async () => {
    await updateAppearanceSettings({
      primaryHex: "#123456",
      secondaryHex: "#654321",
      logoKey: "mitch-risk/reset-logo.png",
      borderRadius: 14,
      pageWidth: "full",
    });
    const deleteSpy = vi.spyOn(storage, "delete").mockResolvedValue();
    try {
      const formData = new FormData();
      formData.set("resetToDefaults", "true");
      formData.set("primaryHex", "not-a-colour");

      const result = await saveAppearanceSettings(undefined, formData);

      expect(result).toEqual({
        ok: true,
        message: "resetSuccess",
        savedAppearance: {
          primaryHex: "",
          secondaryHex: "",
          logoKey: "",
          borderRadius: 10,
          pageWidth: "constrained",
        },
      });
      expect(deleteSpy).toHaveBeenCalledWith("mitch-risk/reset-logo.png");
      expect(await getAppearanceSettings()).toEqual({
        primaryHex: "",
        secondaryHex: "",
        logoKey: "",
        borderRadius: 10,
        pageWidth: "constrained",
      });
    } finally {
      deleteSpy.mockRestore();
    }
  });

  it("prefers a newly uploaded logo over a stale removeLogo flag", async () => {
    await updateAppearanceSettings({
      primaryHex: "",
      secondaryHex: "",
      logoKey: "mitch-risk/old-logo.png",
      borderRadius: 10,
      pageWidth: "constrained",
    });
    const saveSpy = vi.spyOn(storage, "save").mockResolvedValue();
    const deleteSpy = vi.spyOn(storage, "delete").mockResolvedValue();
    try {
      const formData = new FormData();
      formData.set("primaryHex", "");
      formData.set("secondaryHex", "");
      formData.set("borderRadius", "10");
      formData.set("pageWidth", "constrained");
      formData.set("removeLogo", "true");
      formData.set(
        "logoFile",
        new File(
          [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
          "replacement.png",
          { type: "image/png" },
        ),
      );

      const result = await saveAppearanceSettings(undefined, formData);

      expect(result?.ok).toBe(true);
      expect(saveSpy).toHaveBeenCalledTimes(1);
      const appearance = await getAppearanceSettings();
      expect(appearance.logoKey).toMatch(/^mitch-risk\/logo-.*\.png$/);
      expect(appearance.logoKey).not.toBe("mitch-risk/old-logo.png");
      expect(deleteSpy).toHaveBeenCalledWith("mitch-risk/old-logo.png");
    } finally {
      saveSpy.mockRestore();
      deleteSpy.mockRestore();
    }
  });

  it("removes the logo when only removeLogo is sent", async () => {
    await updateAppearanceSettings({
      primaryHex: "",
      secondaryHex: "",
      logoKey: "mitch-risk/removed-logo.png",
      borderRadius: 10,
      pageWidth: "constrained",
    });
    const saveSpy = vi.spyOn(storage, "save").mockResolvedValue();
    const deleteSpy = vi.spyOn(storage, "delete").mockResolvedValue();
    try {
      const formData = new FormData();
      formData.set("primaryHex", "");
      formData.set("secondaryHex", "");
      formData.set("borderRadius", "10");
      formData.set("pageWidth", "constrained");
      formData.set("removeLogo", "true");

      const result = await saveAppearanceSettings(undefined, formData);

      expect(result?.ok).toBe(true);
      expect(saveSpy).not.toHaveBeenCalled();
      const appearance = await getAppearanceSettings();
      expect(appearance.logoKey).toBe("");
      expect(deleteSpy).toHaveBeenCalledWith("mitch-risk/removed-logo.png");
    } finally {
      saveSpy.mockRestore();
      deleteSpy.mockRestore();
    }
  });

  it("returns a logo field error when logo storage fails", async () => {
    await updateAppearanceSettings({
      primaryHex: "",
      secondaryHex: "",
      logoKey: "mitch-risk/keep-logo.png",
      borderRadius: 10,
      pageWidth: "constrained",
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const saveSpy = vi
      .spyOn(storage, "save")
      .mockRejectedValueOnce(new Error("disk full"));
    try {
      const formData = new FormData();
      formData.set("primaryHex", "");
      formData.set("secondaryHex", "");
      formData.set("borderRadius", "10");
      formData.set("pageWidth", "constrained");
      formData.set(
        "logoFile",
        new File(
          [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
          "logo.png",
          { type: "image/png" },
        ),
      );

      const result = await saveAppearanceSettings(undefined, formData);

      expect(result).toMatchObject({
        ok: false,
        message: "errors.invalidInput",
        field: "logoFile",
      });
      expect((await getAppearanceSettings()).logoKey).toBe(
        "mitch-risk/keep-logo.png",
      );
    } finally {
      saveSpy.mockRestore();
      consoleError.mockRestore();
    }
  });

  it("deletes a newly uploaded logo when appearance settings cannot be saved", async () => {
    await updateAppearanceSettings({
      primaryHex: "",
      secondaryHex: "",
      logoKey: "mitch-risk/keep-logo.png",
      borderRadius: 10,
      pageWidth: "constrained",
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const saveSpy = vi.spyOn(storage, "save").mockResolvedValue();
    const deleteSpy = vi.spyOn(storage, "delete").mockResolvedValue();
    const transactionSpy = vi
      .spyOn(prisma, "$transaction")
      .mockRejectedValueOnce(new Error("db down"));
    try {
      const formData = new FormData();
      formData.set("primaryHex", "#112233");
      formData.set("secondaryHex", "");
      formData.set("borderRadius", "10");
      formData.set("pageWidth", "constrained");
      formData.set(
        "logoFile",
        new File(
          [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
          "replacement.png",
          { type: "image/png" },
        ),
      );

      const result = await saveAppearanceSettings(undefined, formData);

      expect(result).toEqual({
        ok: false,
        message: "errors.invalidInput",
      });
      const uploadedKey = saveSpy.mock.calls[0]?.[0] as string;
      expect(uploadedKey).toMatch(/^mitch-risk\/logo-.*\.png$/);
      expect(deleteSpy).toHaveBeenCalledWith(uploadedKey);
      const appearance = await getAppearanceSettings();
      expect(appearance.logoKey).toBe("mitch-risk/keep-logo.png");
      expect(appearance.primaryHex).toBe("");
    } finally {
      saveSpy.mockRestore();
      deleteSpy.mockRestore();
      transactionSpy.mockRestore();
      consoleError.mockRestore();
    }
  });

  it("keeps a committed appearance update successful when post-commit audit fails", async () => {
    await updateAppearanceSettings({
      primaryHex: "",
      secondaryHex: "",
      logoKey: "",
      borderRadius: 10,
      pageWidth: "constrained",
    });
    vi.mocked(getCurrentUser).mockResolvedValueOnce({
      id: settingsTestUserId,
    } as never);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const auditSpy = vi
      .spyOn(prisma.auditLog, "create")
      .mockRejectedValueOnce(new Error("audit down"));
    try {
      const formData = new FormData();
      formData.set("primaryHex", "#112233");
      formData.set("secondaryHex", "");
      formData.set("borderRadius", "10");
      formData.set("pageWidth", "constrained");

      const result = await saveAppearanceSettings(undefined, formData);

      expect(result).toEqual({
        ok: true,
        message: "success",
        savedAppearance: {
          primaryHex: "#112233",
          secondaryHex: "",
          logoKey: "",
          borderRadius: 10,
          pageWidth: "constrained",
        },
      });
      expect((await getAppearanceSettings()).primaryHex).toBe("#112233");
      expect(consoleError).toHaveBeenCalled();
    } finally {
      auditSpy.mockRestore();
      consoleError.mockRestore();
    }
  });

  it("rejects disallowed upload extensions and leaves settings unchanged", async () => {
    await seedDistinctiveBaselines();

    const formData = uploadsFormData();
    formData.append("allowedExtensions", "html");
    const result = await saveUploadSettings(undefined, formData);

    expect(result).toEqual({
      ok: false,
      message: "errors.invalidInput",
      field: "allowedExtensions",
    });
    const files = await getFileSettings();
    expect(files.maxUploadMb).toBe(33);
    expect(files.allowedExtensions).toEqual(["png", "docx"]);
  });

  it("rejects an empty upload extension selection and leaves settings unchanged", async () => {
    await seedDistinctiveBaselines();

    const formData = new FormData();
    formData.set("maxUploadMb", "12");
    const result = await saveUploadSettings(undefined, formData);

    expect(result).toEqual({
      ok: false,
      message: "errors.extensionsRequired",
      field: "allowedExtensions",
    });
    const files = await getFileSettings();
    expect(files.maxUploadMb).toBe(33);
    expect(files.allowedExtensions).toEqual(["png", "docx"]);
  });

  it("normalizes duplicate upload extensions", async () => {
    await seedDistinctiveBaselines();

    const formData = new FormData();
    formData.set("maxUploadMb", "12");
    formData.append("allowedExtensions", "PNG");
    formData.append("allowedExtensions", "png");
    formData.append("allowedExtensions", " zip ");
    const result = await saveUploadSettings(undefined, formData);

    expect(result?.ok).toBe(true);
    const files = await getFileSettings();
    expect(files.allowedExtensions).toEqual(["png", "zip"]);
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

  it("rejects out-of-range retention values and accepts the maximum", async () => {
    await seedDistinctiveBaselines();

    for (const [field, value] of [
      ["auditRetention", "3651"],
      ["auditRetention", "12abc"],
      ["emailLogRetention", "3651"],
      ["emailLogRetention", "-1"],
    ] as const) {
      const formData =
        field === "auditRetention"
          ? auditRetentionFormData()
          : emailLogRetentionFormData();
      formData.set(field, value);
      const result =
        field === "auditRetention"
          ? await saveAuditRetentionSettings(undefined, formData)
          : await saveEmailLogRetentionSettings(undefined, formData);
      expect(result).toMatchObject({ ok: false, field });
    }
    expect(await getAuditRetention()).toBe(45);
    expect(await getEmailLogRetention()).toBe(18);

    const maxAudit = auditRetentionFormData();
    maxAudit.set("auditRetention", "3650");
    expect((await saveAuditRetentionSettings(undefined, maxAudit))?.ok).toBe(
      true,
    );
    expect(await getAuditRetention()).toBe(3650);

    const maxEmail = emailLogRetentionFormData();
    maxEmail.set("emailLogRetention", "3650");
    expect((await saveEmailLogRetentionSettings(undefined, maxEmail))?.ok).toBe(
      true,
    );
    expect(await getEmailLogRetention()).toBe(3650);
  });

  it("rescores existing assessments only when risk weights change or a rescore is pending", async () => {
    await updateScoringSettings({
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    const changedWeights = {
      CRITICAL: 10,
      HIGH: 2,
      MEDIUM: 3,
      LOW: 10,
    };
    const formData = new FormData();
    formData.set("criticalWeight", "10");
    formData.set("highWeight", "2");
    formData.set("mediumWeight", "3");
    formData.set("lowWeight", "10");
    formData.set("ragAmber", "0.6");
    formData.set("ragGreen", "0.85");

    const result = await saveScoringSettings(undefined, formData);
    expect(result?.ok).toBe(true);
    expect(rescoreScoredAssessments).toHaveBeenCalledTimes(1);
    expect(rescoreScoredAssessments).toHaveBeenCalledWith(changedWeights);

    vi.mocked(rescoreScoredAssessments).mockClear();
    const thresholdOnly = new FormData();
    thresholdOnly.set("criticalWeight", "10");
    thresholdOnly.set("highWeight", "2");
    thresholdOnly.set("mediumWeight", "3");
    thresholdOnly.set("lowWeight", "10");
    thresholdOnly.set("ragAmber", "0.6");
    thresholdOnly.set("ragGreen", "0.9");
    const thresholdResult = await saveScoringSettings(undefined, thresholdOnly);
    expect(thresholdResult?.ok).toBe(true);
    expect(rescoreScoredAssessments).not.toHaveBeenCalled();
  });

  it("keeps new risk weights on rescore failure and retries on the next save", async () => {
    await updateScoringSettings({
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    const changedWeights = {
      CRITICAL: 10,
      HIGH: 2,
      MEDIUM: 3,
      LOW: 10,
    };
    vi.mocked(rescoreScoredAssessments).mockImplementationOnce(
      async (weights) => {
        const persisted = await getScoringSettings();
        expect(persisted.riskWeights).toEqual(weights);
        return rescoreOutcome(0);
      },
    );
    const formData = new FormData();
    formData.set("criticalWeight", "10");
    formData.set("highWeight", "2");
    formData.set("mediumWeight", "3");
    formData.set("lowWeight", "10");
    formData.set("ragAmber", "0.6");
    formData.set("ragGreen", "0.85");

    const result = await saveScoringSettings(undefined, formData);
    expect(result?.ok).toBe(true);
    expect((await getScoringSettings()).riskWeights).toEqual(changedWeights);
    expect(await getScoringRescorePending()).toBe(false);

    vi.mocked(rescoreScoredAssessments).mockRejectedValueOnce(
      new Error("rescore failed"),
    );
    const failedFormData = new FormData();
    failedFormData.set("criticalWeight", "10");
    failedFormData.set("highWeight", "3");
    failedFormData.set("mediumWeight", "3");
    failedFormData.set("lowWeight", "10");
    failedFormData.set("ragAmber", "0.6");
    failedFormData.set("ragGreen", "0.85");
    const failedResult = await saveScoringSettings(undefined, failedFormData);
    expect(failedResult).toEqual({
      ok: false,
      message: "errors.rescoreFailed",
      refresh: true,
    });
    expect((await getScoringSettings()).riskWeights).toEqual({
      CRITICAL: 10,
      HIGH: 3,
      MEDIUM: 3,
      LOW: 10,
    });
    expect(await getScoringRescorePending()).toBe(true);

    vi.mocked(rescoreScoredAssessments).mockClear();
    vi.mocked(rescoreScoredAssessments).mockResolvedValueOnce(
      rescoreOutcome(0),
    );
    const retryResult = await saveScoringSettings(undefined, failedFormData);
    expect(retryResult?.ok).toBe(true);
    expect(rescoreScoredAssessments).toHaveBeenCalledWith({
      CRITICAL: 10,
      HIGH: 3,
      MEDIUM: 3,
      LOW: 10,
    });
    expect(await getScoringRescorePending()).toBe(false);
  });

  it("keeps rescore pending when a rescore reports partial completion", async () => {
    await updateScoringSettings({
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    vi.mocked(rescoreScoredAssessments).mockResolvedValueOnce(
      rescoreOutcome(1, false),
    );
    const formData = new FormData();
    formData.set("criticalWeight", "10");
    formData.set("highWeight", "2");
    formData.set("mediumWeight", "3");
    formData.set("lowWeight", "10");
    formData.set("ragAmber", "0.6");
    formData.set("ragGreen", "0.85");

    const result = await saveScoringSettings(undefined, formData);

    expect(result?.ok).toBe(true);
    expect(await getScoringRescorePending()).toBe(true);
  });

  it("writes scoring weights and rescore pending state in one settings transaction", async () => {
    await updateScoringSettings({
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    const formData = new FormData();
    formData.set("criticalWeight", "10");
    formData.set("highWeight", "7");
    formData.set("mediumWeight", "3");
    formData.set("lowWeight", "1");
    formData.set("ragAmber", "0.6");
    formData.set("ragGreen", "0.85");

    const transactionSpy = vi.spyOn(prisma, "$transaction");
    let transactionCount = 0;
    try {
      await expect(saveScoringSettings(undefined, formData)).resolves.toEqual({
        ok: true,
        message: "success",
      });
      transactionCount = transactionSpy.mock.calls.length;
    } finally {
      transactionSpy.mockRestore();
    }
    expect(transactionCount).toBe(2);
    expect(await getScoringSettings()).toEqual({
      riskWeights: { CRITICAL: 10, HIGH: 7, MEDIUM: 3, LOW: 1 },
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    expect(await getScoringRescorePending()).toBe(false);
  });

  it("rolls back scoring weights when writing the rescore pending flag fails", async () => {
    await updateScoringSettings({
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    const formData = new FormData();
    formData.set("criticalWeight", "10");
    formData.set("highWeight", "7");
    formData.set("mediumWeight", "3");
    formData.set("lowWeight", "1");
    formData.set("ragAmber", "0.6");
    formData.set("ragGreen", "0.85");

    const originalTransaction = prisma.$transaction.bind(prisma);
    const transactionSpy = vi
      .spyOn(prisma, "$transaction")
      .mockImplementationOnce((async (callback: unknown) => {
        return originalTransaction(async (tx) => {
          const originalUpsert = tx.appSetting.upsert.bind(tx.appSetting);
          const failingClient = new Proxy(tx, {
            get(target, property, receiver) {
              if (property !== "appSetting") {
                return Reflect.get(target, property, receiver);
              }
              return new Proxy(target.appSetting, {
                get(appSettingTarget, appSettingProperty, appSettingReceiver) {
                  if (appSettingProperty !== "upsert") {
                    return Reflect.get(
                      appSettingTarget,
                      appSettingProperty,
                      appSettingReceiver,
                    );
                  }
                  return (args: { where?: { key?: string } }) => {
                    if (args.where?.key === "scoring.rescorePending") {
                      throw new Error("scoring pending write failed");
                    }
                    return originalUpsert(args as never);
                  };
                },
              });
            },
          });
          return (callback as (client: typeof tx) => Promise<unknown>)(
            failingClient,
          );
        });
      }) as unknown as typeof prisma.$transaction);
    try {
      await expect(saveScoringSettings(undefined, formData)).rejects.toThrow(
        "scoring pending write failed",
      );
    } finally {
      transactionSpy.mockRestore();
    }
    expect(await getScoringSettings()).toEqual({
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    expect(await getScoringRescorePending()).toBe(false);
  });

  it("keeps rescore pending when a stale rescore finishes after newer weights were rescored", async () => {
    await updateScoringSettings({
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    const newerWeights = { CRITICAL: 1, HIGH: 1, MEDIUM: 1, LOW: 1 };
    vi.mocked(rescoreScoredAssessments).mockImplementationOnce(async () => {
      await updateScoringSettingsWithRescoreState({
        riskWeights: newerWeights,
        ragThresholds: { amber: 0.6, green: 0.85 },
      });
      await completeScoringRescore(newerWeights, true);
      return rescoreOutcome(0);
    });
    const formData = new FormData();
    formData.set("criticalWeight", "10");
    formData.set("highWeight", "2");
    formData.set("mediumWeight", "3");
    formData.set("lowWeight", "10");
    formData.set("ragAmber", "0.6");
    formData.set("ragGreen", "0.85");

    const result = await saveScoringSettings(undefined, formData);
    expect(result?.ok).toBe(true);
    expect((await getScoringSettings()).riskWeights).toEqual(newerWeights);
    expect(await getScoringRescorePending()).toBe(true);
  });

  it("retries a pending rescore manually and redirects with completion feedback", async () => {
    const weights = { CRITICAL: 10, HIGH: 2, MEDIUM: 3, LOW: 10 };
    await updateScoringSettings({
      riskWeights: weights,
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    await setScoringRescorePending(true);
    vi.mocked(rescoreScoredAssessments).mockResolvedValueOnce(
      rescoreOutcome(2),
    );

    await retryScoringRescoreAction();

    expect(rescoreScoredAssessments).toHaveBeenCalledWith(weights);
    expect(await getScoringRescorePending()).toBe(false);
    expect(adminActionMocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/scoring",
    );
    expect(adminActionMocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/health",
    );
    expect(adminActionMocks.redirect).toHaveBeenCalledWith(
      "/admin/scoring?rescore=completed",
    );
  });

  it("keeps rescore pending and redirects with failure feedback when manual retry fails", async () => {
    const weights = { CRITICAL: 10, HIGH: 2, MEDIUM: 3, LOW: 10 };
    await updateScoringSettings({
      riskWeights: weights,
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    await setScoringRescorePending(true);
    vi.mocked(rescoreScoredAssessments).mockRejectedValueOnce(
      new Error("rescore failed"),
    );
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      await retryScoringRescoreAction();
      expect(consoleError).toHaveBeenCalledWith(
        "[scoring] manual rescore retry failed:",
        "rescore failed",
      );
    } finally {
      consoleError.mockRestore();
    }

    expect(await getScoringRescorePending()).toBe(true);
    expect(adminActionMocks.redirect).toHaveBeenCalledWith(
      "/admin/scoring?rescore=failed",
    );
  });

  it("reports pending when manual retry is superseded by newer weights", async () => {
    const weights = { CRITICAL: 10, HIGH: 2, MEDIUM: 3, LOW: 10 };
    const newerWeights = { CRITICAL: 1, HIGH: 1, MEDIUM: 1, LOW: 1 };
    await updateScoringSettings({
      riskWeights: weights,
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    await setScoringRescorePending(true);
    vi.mocked(rescoreScoredAssessments).mockImplementationOnce(async () => {
      await updateScoringSettingsWithRescoreState({
        riskWeights: newerWeights,
        ragThresholds: { amber: 0.6, green: 0.85 },
      });
      await completeScoringRescore(newerWeights, true);
      return rescoreOutcome(0);
    });

    await retryScoringRescoreAction();

    expect((await getScoringSettings()).riskWeights).toEqual(newerWeights);
    expect(await getScoringRescorePending()).toBe(true);
    expect(adminActionMocks.redirect).toHaveBeenCalledWith(
      "/admin/scoring?rescore=pending",
    );
  });

  it("does not rescore when no rescore is pending", async () => {
    await setScoringRescorePending(false);

    await retryScoringRescoreAction();

    expect(rescoreScoredAssessments).not.toHaveBeenCalled();
    expect(adminActionMocks.redirect).not.toHaveBeenCalled();
    expect(adminActionMocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/scoring",
    );
  });

  it("requires settings manage permission to retry a pending rescore", async () => {
    await setScoringRescorePending(true);
    vi.mocked(requirePermission).mockRejectedValueOnce(new Error("forbidden"));

    await expect(retryScoringRescoreAction()).rejects.toThrow("forbidden");
    expect(rescoreScoredAssessments).not.toHaveBeenCalled();
    expect(adminActionMocks.redirect).not.toHaveBeenCalled();
  });

  it("writes scheduling, assessment, and board pack settings atomically", async () => {
    await seedDistinctiveBaselines();
    const transactionSpy = vi
      .spyOn(prisma, "$transaction")
      .mockRejectedValueOnce(new Error("settings transaction failed"));
    try {
      await expect(
        saveSchedulingSettings(undefined, boardPackSchedulingFormData()),
      ).rejects.toThrow("settings transaction failed");
    } finally {
      transactionSpy.mockRestore();
    }
    expect((await getCronSettings()).internalSchedulerEnabled).toBe(false);
    const assessment = await getAssessmentSettings();
    expect(assessment.reminderOffsetDays).toEqual([9]);
    expect(assessment.escalationAfterDays).toBe(6);
    expect(assessment.defaultDueInDays).toBe(40);
    const boardPack = await getBoardPackSettings();
    expect(boardPack.enabled).toBe(false);
    expect(boardPack.recipients).toBe("baseline@example.test");
    expect(boardPack.frequency).toBe("monthly");
  });

  it("writes SSO settings and secrets in one transaction", async () => {
    await prisma.appSetting.deleteMany({
      where: {
        key: {
          in: [
            "sso.entraIdClientSecret",
            "sso.googleClientSecret",
            "sso.oidcClientSecret",
          ],
        },
      },
    });
    await updateSsoSettings({
      entraIdEnabled: false,
      entraIdClientId: "",
      googleEnabled: false,
      googleClientId: "",
      oidcEnabled: false,
      oidcName: "",
      oidcIssuer: "",
      oidcClientId: "",
      autoProvisionRoleId: "",
      allowedDomain: "",
      disableLocalAuth: false,
    });
    const formData = new FormData();
    formData.set("googleEnabled", "on");
    formData.set("googleClientId", "google-client-id");
    formData.set("googleClientSecret", "google-secret");
    formData.set("autoProvisionRoleId", "__none__");
    formData.set("allowedDomain", "");
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);
    const transactionSpy = vi
      .spyOn(prisma, "$transaction")
      .mockRejectedValueOnce(new Error("settings transaction failed"));
    const upsertSpy = vi.spyOn(prisma.appSetting, "upsert");
    try {
      await expect(saveSsoSettings(undefined, formData)).rejects.toThrow(
        "settings transaction failed",
      );
      expect(transactionSpy).toHaveBeenCalledTimes(1);
      const upsertedKeys = upsertSpy.mock.calls.map((call) => {
        const argument = call[0] as { where?: { key?: string } } | undefined;
        return argument?.where?.key;
      });
      expect(upsertedKeys).toContain("sso.googleEnabled");
      expect(upsertedKeys).toContain("sso.googleClientId");
      expect(upsertedKeys).toContain("sso.googleClientSecret");
    } finally {
      transactionSpy.mockRestore();
      upsertSpy.mockRestore();
    }
    const sso = await getSsoSettings();
    expect(sso.googleEnabled).toBe(false);
    expect(sso.googleClientId).toBe("");
    expect((await getSsoSecretConfigured()).google).toBe(false);
  });

  it("rejects RAG thresholds where amber is not below green", async () => {
    await updateScoringSettings({
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    const formData = new FormData();
    formData.set("criticalWeight", "10");
    formData.set("highWeight", "6");
    formData.set("mediumWeight", "3");
    formData.set("lowWeight", "1");
    formData.set("ragAmber", "0.9");
    formData.set("ragGreen", "0.85");

    const result = await saveScoringSettings(undefined, formData);
    expect(result?.ok).toBe(false);
    expect(result?.field).toBe("ragAmber");
    expect((await getScoringSettings()).ragThresholds).toEqual({
      amber: 0.6,
      green: 0.85,
    });
  });

  it("rejects switching storage providers without the required connection fields", async () => {
    await updateStorageSettings({
      provider: "local",
      s3Bucket: "",
      s3Region: "",
      s3AccessKeyId: "",
      s3SecretAccessKey: "",
      azureConnectionString: "",
      azureContainerName: "",
    });

    const s3Form = new FormData();
    s3Form.set("provider", "s3");
    s3Form.set("s3Bucket", "only-bucket");
    const s3Result = await saveStorageSettings(undefined, s3Form);
    expect(s3Result).toMatchObject({
      ok: false,
      field: "s3Region",
    });
    expect((await getStorageSettings()).provider).toBe("local");

    const azureForm = new FormData();
    azureForm.set("provider", "azure");
    azureForm.set("azureContainerName", "");
    const azureResult = await saveStorageSettings(undefined, azureForm);
    expect(azureResult).toMatchObject({
      ok: false,
      field: "azureConnectionString",
    });
    expect((await getStorageSettings()).provider).toBe("local");
  });

  it("preserves hidden storage provider settings when saving another provider", async () => {
    await updateStorageSettings({
      provider: "s3",
      s3Bucket: "existing-bucket",
      s3Region: "eu-west-1",
      s3AccessKeyId: "existing-key",
      s3SecretAccessKey: "existing-secret",
      azureConnectionString: "existing-connection",
      azureContainerName: "existing-container",
    });
    const formData = new FormData();
    formData.set("provider", "local");
    formData.set("s3SecretAccessKey", "draft-s3-secret");
    formData.set("azureConnectionString", "draft-azure-connection");

    const result = await saveStorageSettings(undefined, formData);
    expect(result?.ok).toBe(true);
    const storage = await getStorageSettings();
    expect(storage.provider).toBe("local");
    expect(storage.s3Bucket).toBe("existing-bucket");
    expect(storage.s3SecretAccessKey).toBe("existing-secret");
    expect(storage.azureConnectionString).toBe("existing-connection");
    expect(storage.azureContainerName).toBe("existing-container");
  });

  it("does not persist File values as '[object File]' in SSO or storage settings", async () => {
    await updateStorageSettings({
      provider: "s3",
      s3Bucket: "existing-bucket",
      s3Region: "eu-west-1",
      s3AccessKeyId: "existing-key",
      s3SecretAccessKey: "existing-secret",
      azureConnectionString: "existing-connection",
      azureContainerName: "existing-container",
    });
    await updateSsoSettings({
      entraIdEnabled: false,
      entraIdClientId: "existing-entra-client",
      googleEnabled: false,
      googleClientId: "existing-google-client",
      oidcEnabled: false,
      oidcName: "Existing OIDC",
      oidcIssuer: "https://issuer.example.test",
      oidcClientId: "existing-oidc-client",
      autoProvisionRoleId: "",
      allowedDomain: "example.com",
      disableLocalAuth: false,
    });

    const storageForm = new FormData();
    storageForm.set("provider", new File(["x"], "provider.txt"));
    storageForm.set("s3Bucket", new File(["x"], "bucket.txt"));
    storageForm.set("s3Region", new File(["x"], "region.txt"));
    storageForm.set("s3AccessKeyId", new File(["x"], "key.txt"));
    storageForm.set("s3SecretAccessKey", new File(["x"], "secret.txt"));
    storageForm.set("azureConnectionString", new File(["x"], "connection.txt"));
    storageForm.set("azureContainerName", new File(["x"], "container.txt"));

    const storageResult = await saveStorageSettings(undefined, storageForm);
    expect(storageResult?.ok).toBe(true);
    const storage = await getStorageSettings();
    expect(storage.provider).toBe("s3");
    expect(storage.s3Bucket).toBe("existing-bucket");
    expect(storage.s3Region).toBe("eu-west-1");
    expect(storage.s3AccessKeyId).toBe("existing-key");
    expect(storage.s3SecretAccessKey).toBe("existing-secret");
    expect(storage.azureConnectionString).toBe("existing-connection");
    expect(storage.azureContainerName).toBe("existing-container");
    expect(JSON.stringify(storage)).not.toContain("[object File]");

    const ssoForm = new FormData();
    ssoForm.set("entraIdClientId", new File(["x"], "entra.txt"));
    ssoForm.set("googleClientId", new File(["x"], "google.txt"));
    ssoForm.set("oidcName", new File(["x"], "oidc.txt"));
    ssoForm.set("oidcIssuer", new File(["x"], "issuer.txt"));
    ssoForm.set("oidcClientId", new File(["x"], "oidc-client.txt"));
    ssoForm.set("allowedDomain", "example.com");
    ssoForm.set("autoProvisionRoleId", new File(["x"], "role.txt"));

    const ssoResult = await saveSsoSettings(undefined, ssoForm);
    expect(ssoResult).toEqual({
      ok: false,
      message: "errors.invalidInput",
      field: "autoProvisionRoleId",
    });
    expect(JSON.stringify(await getSsoSettings())).not.toContain(
      "[object File]",
    );

    const ssoDisabledForm = new FormData();
    ssoDisabledForm.set("entraIdClientId", new File(["x"], "entra.txt"));
    ssoDisabledForm.set("googleClientId", new File(["x"], "google.txt"));
    ssoDisabledForm.set("oidcName", new File(["x"], "oidc.txt"));
    ssoDisabledForm.set("oidcIssuer", new File(["x"], "issuer.txt"));
    ssoDisabledForm.set("oidcClientId", new File(["x"], "oidc-client.txt"));
    ssoDisabledForm.set("allowedDomain", "example.com");

    const ssoDisabledResult = await saveSsoSettings(undefined, ssoDisabledForm);
    expect(ssoDisabledResult?.ok).toBe(true);
    const sso = await getSsoSettings();
    expect(sso.entraIdClientId).toBe("existing-entra-client");
    expect(sso.googleClientId).toBe("existing-google-client");
    expect(sso.oidcName).toBe("Existing OIDC");
    expect(sso.oidcIssuer).toBe("https://issuer.example.test");
    expect(sso.oidcClientId).toBe("existing-oidc-client");
    expect(JSON.stringify(sso)).not.toContain("[object File]");

    const ssoEnabledForm = new FormData();
    ssoEnabledForm.set("googleEnabled", "on");
    ssoEnabledForm.set("googleClientId", new File(["x"], "google.txt"));
    ssoEnabledForm.set("googleClientSecret", "google-secret");
    ssoEnabledForm.set("oidcName", new File(["x"], "oidc.txt"));
    ssoEnabledForm.set("allowedDomain", "example.com");

    const ssoEnabledResult = await saveSsoSettings(undefined, ssoEnabledForm);
    expect(ssoEnabledResult?.ok).toBe(true);
    const enabledSso = await getSsoSettings();
    expect(enabledSso.googleEnabled).toBe(true);
    expect(enabledSso.googleClientId).toBe("existing-google-client");
    expect(enabledSso.oidcName).toBe("Existing OIDC");
    expect(JSON.stringify(enabledSso)).not.toContain("[object File]");
    expect((await getSsoSecretConfigured()).google).toBe(true);
  });

  it("preserves disabled SSO provider settings when saving", async () => {
    await updateSsoSettings({
      entraIdEnabled: true,
      entraIdClientId: "existing-entra-client",
      googleEnabled: true,
      googleClientId: "existing-google-client",
      oidcEnabled: true,
      oidcName: "Existing OIDC",
      oidcIssuer: "https://issuer.example.test",
      oidcClientId: "existing-oidc-client",
      autoProvisionRoleId: "",
      allowedDomain: "",
      disableLocalAuth: false,
    });
    const formData = new FormData();
    formData.set("autoProvisionRoleId", "");
    formData.set("allowedDomain", "");
    formData.set("entraIdClientSecret", "draft-entra-secret");
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);

    try {
      const result = await saveSsoSettings(undefined, formData);
      expect(result?.ok).toBe(true);
      const sso = await getSsoSettings();
      expect(sso.entraIdEnabled).toBe(false);
      expect(sso.entraIdClientId).toBe("existing-entra-client");
      expect(sso.googleClientId).toBe("existing-google-client");
      expect(sso.oidcIssuer).toBe("https://issuer.example.test");
      expect(sso.oidcClientId).toBe("existing-oidc-client");
      const configuredSecrets = await getSsoSecretConfigured();
      expect(configuredSecrets.entraId).toBe(false);
    } finally {
      await prisma.auditLog.deleteMany({
        where: {
          userId: settingsTestUserId,
          action: "UPDATE_SETTINGS",
          entityId: "sso",
        },
      });
    }
  });

  it("rejects enabling custom OIDC with an invalid or non-public issuer", async () => {
    await updateSsoSettings({
      entraIdEnabled: false,
      entraIdClientId: "",
      googleEnabled: false,
      googleClientId: "",
      oidcEnabled: false,
      oidcName: "",
      oidcIssuer: "",
      oidcClientId: "",
      autoProvisionRoleId: "",
      allowedDomain: "",
      disableLocalAuth: false,
    });
    const formData = new FormData();
    formData.set("oidcEnabled", "on");
    formData.set("oidcName", "Unsafe OIDC");
    formData.set("oidcIssuer", "http://127.0.0.1:8080/realms/main");
    formData.set("oidcClientId", "oidc-client");
    formData.set("oidcClientSecret", "oidc-secret");
    formData.set("autoProvisionRoleId", "__none__");
    formData.set("allowedDomain", "");
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);

    const result = await saveSsoSettings(undefined, formData);
    expect(result).toEqual({
      ok: false,
      message: "errors.oidcIssuerInvalid",
      field: "oidcIssuer",
    });
    const sso = await getSsoSettings();
    expect(sso.oidcEnabled).toBe(false);
    expect(sso.oidcIssuer).toBe("");
    expect((await getSsoSecretConfigured()).oidc).toBe(false);
  });

  it("saves custom OIDC with a trimmed public HTTPS issuer", async () => {
    await updateSsoSettings({
      entraIdEnabled: false,
      entraIdClientId: "",
      googleEnabled: false,
      googleClientId: "",
      oidcEnabled: false,
      oidcName: "",
      oidcIssuer: "",
      oidcClientId: "",
      autoProvisionRoleId: "",
      allowedDomain: "",
      disableLocalAuth: false,
    });
    const formData = new FormData();
    formData.set("oidcEnabled", "on");
    formData.set("oidcName", "Company OIDC");
    formData.set("oidcIssuer", " https://issuer.example.test/realms/main ");
    formData.set("oidcClientId", "oidc-client");
    formData.set("oidcClientSecret", "oidc-secret");
    formData.set("autoProvisionRoleId", "__none__");
    formData.set("allowedDomain", "");
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);

    try {
      const result = await saveSsoSettings(undefined, formData);
      expect(result?.ok).toBe(true);
      const sso = await getSsoSettings();
      expect(sso.oidcEnabled).toBe(true);
      expect(sso.oidcIssuer).toBe("https://issuer.example.test/realms/main");
      expect(sso.oidcClientId).toBe("oidc-client");
      expect((await getSsoSecretConfigured()).oidc).toBe(true);
    } finally {
      await prisma.auditLog.deleteMany({
        where: {
          userId: settingsTestUserId,
          action: "UPDATE_SETTINGS",
          entityId: "sso",
        },
      });
    }
  });

  it("rejects enabling Microsoft Entra ID without a pinned tenant issuer", async () => {
    const previousIssuer = process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
    delete process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
    try {
      const formData = new FormData();
      formData.set("entraIdEnabled", "on");
      formData.set("entraIdClientId", "entra-client");
      formData.set("entraIdClientSecret", "entra-secret");
      formData.set("autoProvisionRoleId", "__none__");
      formData.set("allowedDomain", "example.test");
      const result = await saveSsoSettings(undefined, formData);
      expect(result).toEqual({
        ok: false,
        message: "errors.entraTenantIssuerRequired",
      });
      expect((await getSsoSettings()).entraIdEnabled).toBe(false);
    } finally {
      if (previousIssuer === undefined) {
        delete process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
      } else {
        process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER = previousIssuer;
      }
    }
  });

  it("rejects preserving an out-of-scope SSO auto-provision role", async () => {
    const broadRole = await prisma.role.create({
      data: {
        name: `Out of scope SSO role ${Date.now()}`,
        permissions: ["users:manage"],
      },
    });
    try {
      await updateSsoSettings({
        entraIdEnabled: false,
        entraIdClientId: "",
        googleEnabled: false,
        googleClientId: "",
        oidcEnabled: false,
        oidcName: "",
        oidcIssuer: "",
        oidcClientId: "",
        autoProvisionRoleId: broadRole.id,
        allowedDomain: "",
        disableLocalAuth: false,
      });
      const formData = new FormData();
      formData.set("autoProvisionRoleId", broadRole.id);
      formData.set("allowedDomain", "");
      const rejected = await saveSsoSettings(undefined, formData);
      expect(rejected).toEqual({
        ok: false,
        message: "errors.invalidInput",
        field: "autoProvisionRoleId",
      });
      expect((await getSsoSettings()).autoProvisionRoleId).toBe(broadRole.id);

      const clearForm = new FormData();
      clearForm.set("autoProvisionRoleId", "__none__");
      clearForm.set("allowedDomain", "");
      vi.mocked(requirePermission).mockResolvedValueOnce({
        id: settingsTestUserId,
        permissions: ["settings:manage", "security:manage"],
      } as never);
      const cleared = await saveSsoSettings(undefined, clearForm);
      expect(cleared?.ok).toBe(true);
      expect((await getSsoSettings()).autoProvisionRoleId).toBe("");
    } finally {
      await prisma.role.deleteMany({ where: { id: broadRole.id } });
    }
  });

  it("allows preserving a locked out-of-scope auto-provision role when saving unrelated SSO fields", async () => {
    const broadRole = await prisma.role.create({
      data: {
        name: `Locked SSO role ${Date.now()}`,
        permissions: ["users:manage"],
      },
    });
    try {
      await updateSsoSettings({
        entraIdEnabled: false,
        entraIdClientId: "",
        googleEnabled: false,
        googleClientId: "",
        oidcEnabled: false,
        oidcName: "",
        oidcIssuer: "",
        oidcClientId: "",
        autoProvisionRoleId: broadRole.id,
        allowedDomain: "",
        disableLocalAuth: false,
      });
      const formData = new FormData();
      formData.set("autoProvisionRoleId", "__preserve__");
      formData.set("allowedDomain", "example.com");
      vi.mocked(requirePermission).mockResolvedValueOnce({
        id: settingsTestUserId,
        permissions: ["settings:manage", "security:manage"],
      } as never);

      const result = await saveSsoSettings(undefined, formData);
      expect(result?.ok).toBe(true);
      const sso = await getSsoSettings();
      expect(sso.autoProvisionRoleId).toBe(broadRole.id);
      expect(sso.allowedDomain).toBe("example.com");
    } finally {
      await prisma.role.deleteMany({ where: { id: broadRole.id } });
    }
  });

  it("rejects preserving an out-of-scope auto-provision role when saving enables provisioning", async () => {
    const broadRole = await prisma.role.create({
      data: {
        name: `Enabled Locked SSO role ${Date.now()}`,
        permissions: ["users:manage"],
      },
    });
    try {
      await updateSsoSettings({
        entraIdEnabled: false,
        entraIdClientId: "",
        googleEnabled: false,
        googleClientId: "",
        oidcEnabled: false,
        oidcName: "",
        oidcIssuer: "",
        oidcClientId: "",
        autoProvisionRoleId: broadRole.id,
        allowedDomain: "example.com",
        disableLocalAuth: false,
      });
      const formData = new FormData();
      formData.set("googleEnabled", "on");
      formData.set("googleClientId", "google-client");
      formData.set("googleClientSecret", "google-secret");
      formData.set("autoProvisionRoleId", "__preserve__");
      formData.set("allowedDomain", "example.com");
      vi.mocked(requirePermission).mockResolvedValueOnce({
        id: settingsTestUserId,
        permissions: ["settings:manage", "security:manage"],
      } as never);

      const result = await saveSsoSettings(undefined, formData);
      expect(result).toEqual({
        ok: false,
        message: "errors.invalidInput",
        field: "autoProvisionRoleId",
      });
      const sso = await getSsoSettings();
      expect(sso.googleEnabled).toBe(false);
      expect(sso.autoProvisionRoleId).toBe(broadRole.id);
    } finally {
      await prisma.role.deleteMany({ where: { id: broadRole.id } });
    }
  });

  it("rejects malformed allowedDomain values when saving SSO settings", async () => {
    const formData = new FormData();
    formData.set("autoProvisionRoleId", "__none__");
    formData.set("allowedDomain", "@");
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);

    const result = await saveSsoSettings(undefined, formData);
    expect(result).toMatchObject({
      ok: false,
      field: "allowedDomain",
      message: "errors.invalidInput",
    });
  });

  it("saves the explicit no-auto-provisioning role option as blank", async () => {
    await updateSsoSettings({
      entraIdEnabled: false,
      entraIdClientId: "",
      googleEnabled: false,
      googleClientId: "",
      oidcEnabled: false,
      oidcName: "",
      oidcIssuer: "",
      oidcClientId: "",
      autoProvisionRoleId: "",
      allowedDomain: "",
      disableLocalAuth: false,
    });
    const formData = new FormData();
    formData.set("autoProvisionRoleId", "__none__");
    formData.set("allowedDomain", "example.com");
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);

    try {
      const result = await saveSsoSettings(undefined, formData);
      expect(result?.ok).toBe(true);
      const sso = await getSsoSettings();
      expect(sso.autoProvisionRoleId).toBe("");
      expect(sso.allowedDomain).toBe("example.com");
    } finally {
      await prisma.auditLog.deleteMany({
        where: {
          userId: settingsTestUserId,
          action: "UPDATE_SETTINGS",
          entityId: "sso",
        },
      });
    }
  });

  it("rejects disabling local auth without a usable SSO provider secret", async () => {
    await prisma.appSetting.deleteMany({
      where: { key: "sso.entraIdClientSecret" },
    });
    await updateSsoSettings({
      entraIdEnabled: true,
      entraIdClientId: "entra-client",
      googleEnabled: false,
      googleClientId: "",
      oidcEnabled: false,
      oidcName: "",
      oidcIssuer: "",
      oidcClientId: "",
      autoProvisionRoleId: "",
      allowedDomain: "",
      disableLocalAuth: false,
    });
    const formData = new FormData();
    formData.set("entraIdEnabled", "on");
    formData.set("entraIdClientId", "entra-client");
    formData.set("autoProvisionRoleId", "__none__");
    formData.set("disableLocalAuth", "on");
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);

    try {
      const result = await saveSsoSettings(undefined, formData);
      expect(result).toMatchObject({
        ok: false,
        field: "disableLocalAuth",
        message: "errors.disableLocalAuthRequiresSso",
      });
      const sso = await getSsoSettings();
      expect(sso.disableLocalAuth).toBe(false);
    } finally {
      await prisma.auditLog.deleteMany({
        where: {
          userId: settingsTestUserId,
          action: "UPDATE_SETTINGS",
          entityId: "sso",
        },
      });
    }
  });

  it("rejects disabling local auth when the submitted secret is whitespace only", async () => {
    await prisma.appSetting.deleteMany({
      where: { key: "sso.entraIdClientSecret" },
    });
    await updateSsoSettings({
      entraIdEnabled: true,
      entraIdClientId: "entra-client",
      googleEnabled: false,
      googleClientId: "",
      oidcEnabled: false,
      oidcName: "",
      oidcIssuer: "",
      oidcClientId: "",
      autoProvisionRoleId: "",
      allowedDomain: "",
      disableLocalAuth: false,
    });
    const formData = new FormData();
    formData.set("entraIdEnabled", "on");
    formData.set("entraIdClientId", "entra-client");
    formData.set("entraIdClientSecret", "   ");
    formData.set("autoProvisionRoleId", "__none__");
    formData.set("disableLocalAuth", "on");
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);

    try {
      const result = await saveSsoSettings(undefined, formData);
      expect(result).toMatchObject({
        ok: false,
        field: "disableLocalAuth",
        message: "errors.disableLocalAuthRequiresSso",
      });
      const sso = await getSsoSettings();
      expect(sso.disableLocalAuth).toBe(false);
    } finally {
      await prisma.auditLog.deleteMany({
        where: {
          userId: settingsTestUserId,
          action: "UPDATE_SETTINGS",
          entityId: "sso",
        },
      });
    }
  });

  it("rejects disabling local auth when the stored provider secret is undecryptable", async () => {
    const parts = encryptSecret("original-secret").split(":");
    parts[2] = Buffer.from("tampered-ciphertext").toString("base64");
    await prisma.appSetting.upsert({
      where: { key: "sso.entraIdClientSecret" },
      update: { value: parts.join(":"), isSecret: true },
      create: {
        key: "sso.entraIdClientSecret",
        category: "sso",
        value: parts.join(":"),
        isSecret: true,
      },
    });
    await updateSsoSettings({
      entraIdEnabled: true,
      entraIdClientId: "entra-client",
      googleEnabled: false,
      googleClientId: "",
      oidcEnabled: false,
      oidcName: "",
      oidcIssuer: "",
      oidcClientId: "",
      autoProvisionRoleId: "",
      allowedDomain: "",
      disableLocalAuth: false,
    });
    const formData = new FormData();
    formData.set("entraIdEnabled", "on");
    formData.set("entraIdClientId", "entra-client");
    formData.set("autoProvisionRoleId", "__none__");
    formData.set("disableLocalAuth", "on");
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);

    try {
      const result = await saveSsoSettings(undefined, formData);
      expect(result).toMatchObject({
        ok: false,
        field: "disableLocalAuth",
        message: "errors.disableLocalAuthRequiresSso",
      });
      const sso = await getSsoSettings();
      expect(sso.disableLocalAuth).toBe(false);
    } finally {
      consoleError.mockRestore();
      await prisma.auditLog.deleteMany({
        where: {
          userId: settingsTestUserId,
          action: "UPDATE_SETTINGS",
          entityId: "sso",
        },
      });
    }
  });

  it("rejects Entra-only SSO mode without a valid allowed domain", async () => {
    await prisma.appSetting.deleteMany({
      where: { key: "sso.entraIdClientSecret" },
    });
    await updateSsoSettings({
      entraIdEnabled: true,
      entraIdClientId: "entra-client",
      googleEnabled: false,
      googleClientId: "",
      oidcEnabled: false,
      oidcName: "",
      oidcIssuer: "",
      oidcClientId: "",
      autoProvisionRoleId: "",
      allowedDomain: "",
      disableLocalAuth: false,
    });
    const formData = new FormData();
    formData.set("entraIdEnabled", "on");
    formData.set("entraIdClientId", "entra-client");
    formData.set("entraIdClientSecret", "fresh-entra-secret");
    formData.set("autoProvisionRoleId", "__none__");
    formData.set("allowedDomain", "");
    formData.set("disableLocalAuth", "on");
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);

    try {
      const result = await saveSsoSettings(undefined, formData);
      expect(result).toMatchObject({
        ok: false,
        field: "disableLocalAuth",
        message: "errors.disableLocalAuthRequiresSso",
      });
      const sso = await getSsoSettings();
      expect(sso.disableLocalAuth).toBe(false);
    } finally {
      await prisma.auditLog.deleteMany({
        where: {
          userId: settingsTestUserId,
          action: "UPDATE_SETTINGS",
          entityId: "sso",
        },
      });
    }
  });

  it("allows disabling local auth when a usable provider secret is submitted", async () => {
    await prisma.appSetting.deleteMany({
      where: { key: "sso.entraIdClientSecret" },
    });
    await updateSsoSettings({
      entraIdEnabled: true,
      entraIdClientId: "entra-client",
      googleEnabled: false,
      googleClientId: "",
      oidcEnabled: false,
      oidcName: "",
      oidcIssuer: "",
      oidcClientId: "",
      autoProvisionRoleId: "",
      allowedDomain: "example.test",
      disableLocalAuth: false,
    });
    const formData = new FormData();
    formData.set("entraIdEnabled", "on");
    formData.set("entraIdClientId", "entra-client");
    formData.set("entraIdClientSecret", "fresh-entra-secret");
    formData.set("autoProvisionRoleId", "__none__");
    formData.set("allowedDomain", "example.test");
    formData.set("disableLocalAuth", "on");
    vi.mocked(requirePermission).mockResolvedValueOnce({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);

    try {
      const result = await saveSsoSettings(undefined, formData);
      expect(result?.ok).toBe(true);
      const sso = await getSsoSettings();
      expect(sso.disableLocalAuth).toBe(true);
      const secrets = await getSsoSecretConfigured();
      expect(secrets.entraId).toBe(true);
    } finally {
      await prisma.auditLog.deleteMany({
        where: {
          userId: settingsTestUserId,
          action: "UPDATE_SETTINGS",
          entityId: "sso",
        },
      });
    }
  });

  it("rejects incomplete Entra enable settings with the relevant field", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);
    const resetSso = async () => {
      await prisma.appSetting.deleteMany({
        where: {
          key: {
            in: [
              "sso.entraIdClientSecret",
              "sso.googleClientSecret",
              "sso.oidcClientSecret",
            ],
          },
        },
      });
      await updateSsoSettings({
        entraIdEnabled: false,
        entraIdClientId: "",
        googleEnabled: false,
        googleClientId: "",
        oidcEnabled: false,
        oidcName: "",
        oidcIssuer: "",
        oidcClientId: "",
        autoProvisionRoleId: "",
        allowedDomain: "",
        disableLocalAuth: false,
      });
    };
    const cases: {
      label: string;
      fields: Record<string, string>;
      expectedField:
        "entraIdClientId" | "entraIdClientSecret" | "allowedDomain";
    }[] = [
      {
        label: "missing Entra client id",
        fields: {
          entraIdEnabled: "on",
          entraIdClientId: "",
          entraIdClientSecret: "entra-secret",
          allowedDomain: "example.test",
        },
        expectedField: "entraIdClientId",
      },
      {
        label: "missing Entra client secret",
        fields: {
          entraIdEnabled: "on",
          entraIdClientId: "entra-client",
          allowedDomain: "example.test",
        },
        expectedField: "entraIdClientSecret",
      },
      {
        label: "missing Entra allowed domain",
        fields: {
          entraIdEnabled: "on",
          entraIdClientId: "entra-client",
          entraIdClientSecret: "entra-secret",
          allowedDomain: "",
        },
        expectedField: "allowedDomain",
      },
    ];
    for (const testCase of cases) {
      await resetSso();
      const formData = new FormData();
      formData.set("autoProvisionRoleId", "__none__");
      for (const [key, value] of Object.entries(testCase.fields)) {
        formData.set(key, value);
      }
      const result = await saveSsoSettings(undefined, formData);
      expect(result, testCase.label).toEqual({
        ok: false,
        message: "errors.invalidInput",
        field: testCase.expectedField,
      });
      expect((await getSsoSettings()).entraIdEnabled, testCase.label).toBe(
        false,
      );
      expect((await getSsoSecretConfigured()).entraId, testCase.label).toBe(
        false,
      );
    }
  });

  it("rejects incomplete Google and OIDC enable settings with the relevant field", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      id: settingsTestUserId,
      permissions: ["settings:manage", "security:manage"],
    } as never);
    const resetSso = async () => {
      await prisma.appSetting.deleteMany({
        where: {
          key: {
            in: [
              "sso.entraIdClientSecret",
              "sso.googleClientSecret",
              "sso.oidcClientSecret",
            ],
          },
        },
      });
      await updateSsoSettings({
        entraIdEnabled: false,
        entraIdClientId: "",
        googleEnabled: false,
        googleClientId: "",
        oidcEnabled: false,
        oidcName: "",
        oidcIssuer: "",
        oidcClientId: "",
        autoProvisionRoleId: "",
        allowedDomain: "",
        disableLocalAuth: false,
      });
    };
    const cases: {
      label: string;
      fields: Record<string, string>;
      expectedField:
        | "googleClientId"
        | "googleClientSecret"
        | "oidcClientId"
        | "oidcClientSecret";
    }[] = [
      {
        label: "missing Google client id",
        fields: {
          googleEnabled: "on",
          googleClientId: "",
          googleClientSecret: "google-secret",
        },
        expectedField: "googleClientId",
      },
      {
        label: "missing Google client secret",
        fields: {
          googleEnabled: "on",
          googleClientId: "google-client",
        },
        expectedField: "googleClientSecret",
      },
      {
        label: "missing OIDC client id",
        fields: {
          oidcEnabled: "on",
          oidcName: "Company OIDC",
          oidcIssuer: "https://issuer.example.test/realms/main",
          oidcClientId: "",
          oidcClientSecret: "oidc-secret",
        },
        expectedField: "oidcClientId",
      },
      {
        label: "missing OIDC client secret",
        fields: {
          oidcEnabled: "on",
          oidcName: "Company OIDC",
          oidcIssuer: "https://issuer.example.test/realms/main",
          oidcClientId: "oidc-client",
        },
        expectedField: "oidcClientSecret",
      },
    ];
    for (const testCase of cases) {
      await resetSso();
      const formData = new FormData();
      formData.set("autoProvisionRoleId", "__none__");
      formData.set("allowedDomain", "");
      for (const [key, value] of Object.entries(testCase.fields)) {
        formData.set(key, value);
      }
      const result = await saveSsoSettings(undefined, formData);
      expect(result, testCase.label).toEqual({
        ok: false,
        message: "errors.invalidInput",
        field: testCase.expectedField,
      });
      const sso = await getSsoSettings();
      expect(sso.googleEnabled, testCase.label).toBe(false);
      expect(sso.oidcEnabled, testCase.label).toBe(false);
      const secrets = await getSsoSecretConfigured();
      expect(secrets.google, testCase.label).toBe(false);
      expect(secrets.oidc, testCase.label).toBe(false);
    }
  });

  it("records only the changed settings keys in the audit log", async () => {
    await seedDistinctiveBaselines();
    await updateAssessmentSettings({ defaultDueInDays: 30 });
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: settingsTestUserId,
    } as never);

    try {
      const result = await saveSchedulingSettings(
        undefined,
        schedulingFormData(),
      );
      expect(result?.ok).toBe(true);

      const entry = await prisma.auditLog.findFirst({
        where: {
          userId: settingsTestUserId,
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
