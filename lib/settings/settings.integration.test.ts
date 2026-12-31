import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Prisma } from "../../prisma/generated/prisma/client";

import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import {
  getCachedRateLimitConfig,
  rememberRateLimitConfig,
} from "@/lib/rate-limit-config";
import {
  getAppearanceSettings,
  getAssessmentSettings,
  getAuditRetention,
  getEmailLogRetention,
  getEmailSecret,
  getEmailSettings,
  getOrganizationSettings,
  getSsoSecret,
  getSsoSecretConfigured,
  getStorageTestResult,
  getTrustCenterSettings,
  getUpdateSettings,
  saveStorageTestResult,
  updateAppearanceSettings,
  updateAssessmentSettings,
  updateEmailSettings,
  updateOrganizationSettings,
  updateTrustCenterSettings,
  updateUpdateSettings,
} from "@/lib/settings";

// Categories this suite mutates. We snapshot them before and restore them
// after so the tests are non-destructive even if pointed at a populated
// database (the primary protection is a dedicated test DB — see vitest.setup).
const MUTATED_CATEGORIES = [
  "organization",
  "email",
  "appearance",
  "sso",
  "assessments",
  "audit",
  "trustcenter",
  "updates",
];

let settingsSnapshot: {
  key: string;
  category: string;
  value: Prisma.JsonValue;
  isSecret: boolean;
}[] = [];

async function snapshotSettings() {
  settingsSnapshot = await prisma.appSetting.findMany({
    where: { category: { in: MUTATED_CATEGORIES } },
    select: { key: true, category: true, value: true, isSecret: true },
  });
}

async function restoreSettings() {
  await prisma.appSetting.deleteMany({
    where: { category: { in: MUTATED_CATEGORIES } },
  });
  if (settingsSnapshot.length > 0) {
    await prisma.appSetting.createMany({
      data: settingsSnapshot.map((row) => ({
        key: row.key,
        category: row.category,
        value: row.value as Prisma.InputJsonValue,
        isSecret: row.isSecret,
      })),
    });
  }
}

beforeAll(async () => {
  await snapshotSettings();
  // Deterministic baseline for the assertions below.
  await prisma.appSetting.deleteMany({
    where: { category: { in: MUTATED_CATEGORIES } },
  });
  await updateOrganizationSettings({
    name: "mitch-risk",
    supportEmail: "",
    defaultLocale: "en",
  });
});

afterAll(async () => {
  await restoreSettings();
  await prisma.$disconnect();
});

describe("settings persistence (integration)", () => {
  it("persists organization settings and reads them back", async () => {
    await updateOrganizationSettings({
      name: "Acme Risk",
      supportEmail: "",
      defaultLocale: "en",
    });
    const organization = await getOrganizationSettings();
    expect(organization.name).toBe("Acme Risk");
  });

  it("falls back to the default name when a legacy stored organization name is whitespace only", async () => {
    await prisma.appSetting.upsert({
      where: { key: "organization.name" },
      update: { value: "   " },
      create: {
        key: "organization.name",
        category: "organization",
        value: "   ",
      },
    });

    const organization = await getOrganizationSettings();
    expect(organization.name).toBe("mitch-risk");
  });

  it("persists the default language", async () => {
    await updateOrganizationSettings({
      name: "Acme Risk",
      supportEmail: "",
      defaultLocale: "es",
    });
    const organization = await getOrganizationSettings();
    expect(organization.defaultLocale).toBe("es");
  });

  it("stores the SMTP password encrypted at rest and redacts it on read", async () => {
    await updateEmailSettings({
      smtpHost: "smtp.example.test",
      smtpPort: 587,
      smtpUser: "mailer",
      fromAddress: "",
      fromName: "mitch-risk",
      smtpPassword: "s3cr3t-password",
    });

    const row = await prisma.appSetting.findUnique({
      where: { key: "email.smtpPassword" },
    });
    expect(row).not.toBeNull();
    expect(row?.isSecret).toBe(true);
    expect(typeof row?.value).toBe("string");
    expect(row?.value).not.toBe("s3cr3t-password");
    expect(decryptSecret(row?.value as string)).toBe("s3cr3t-password");

    const email = await getEmailSettings();
    expect(email.smtpHost).toBe("smtp.example.test");
    expect(email.smtpPasswordConfigured).toBe(true);
    expect(JSON.stringify(email)).not.toContain("s3cr3t-password");
  });

  it("keeps the existing secret when the password is left blank (write-only)", async () => {
    const before = await prisma.appSetting.findUnique({
      where: { key: "email.smtpPassword" },
    });

    await updateEmailSettings({
      smtpHost: "smtp.changed.test",
      smtpPort: 2525,
      smtpUser: "mailer",
      fromAddress: "",
      fromName: "mitch-risk",
      smtpPassword: "",
    });

    const after = await prisma.appSetting.findUnique({
      where: { key: "email.smtpPassword" },
    });
    expect(after?.value).toBe(before?.value);

    const email = await getEmailSettings();
    expect(email.smtpHost).toBe("smtp.changed.test");
    expect(email.smtpPasswordConfigured).toBe(true);
  });

  it("keeps the existing secret when the password is whitespace only", async () => {
    const before = await prisma.appSetting.findUnique({
      where: { key: "email.smtpPassword" },
    });

    await updateEmailSettings({
      smtpHost: "smtp.changed.test",
      smtpPort: 2525,
      smtpUser: "mailer",
      fromAddress: "",
      fromName: "mitch-risk",
      smtpPassword: "   ",
    });

    const after = await prisma.appSetting.findUnique({
      where: { key: "email.smtpPassword" },
    });
    expect(after?.value).toBe(before?.value);

    const email = await getEmailSettings();
    expect(email.smtpPasswordConfigured).toBe(true);
  });
});

describe("secret decryption failure degrades gracefully (integration)", () => {
  // Tamper a real payload's ciphertext so decryption fails its GCM auth check —
  // the same failure mode as a changed APP_ENCRYPTION_KEY.
  function tamperedPayload(): string {
    const parts = encryptSecret("original-secret").split(":");
    parts[2] = Buffer.from("a-different-plaintext-entirely").toString("base64");
    return parts.join(":");
  }

  it("returns null (not throw) when the SMTP secret can't be decrypted", async () => {
    await prisma.appSetting.upsert({
      where: { key: "email.smtpPassword" },
      update: { value: tamperedPayload() },
      create: {
        key: "email.smtpPassword",
        category: "email",
        value: tamperedPayload(),
        isSecret: true,
      },
    });

    await expect(getEmailSecret()).resolves.toBeNull();
    const email = await getEmailSettings();
    expect(email.smtpPasswordConfigured).toBe(false);
  });

  it("treats a whitespace-only stored SMTP secret as unconfigured", async () => {
    await prisma.appSetting.upsert({
      where: { key: "email.smtpPassword" },
      update: { value: encryptSecret("   ") },
      create: {
        key: "email.smtpPassword",
        category: "email",
        value: encryptSecret("   "),
        isSecret: true,
      },
    });

    await expect(getEmailSecret()).resolves.toBeNull();
    const email = await getEmailSettings();
    expect(email.smtpPasswordConfigured).toBe(false);
  });

  it("returns null (not throw) when an SSO secret can't be decrypted", async () => {
    await prisma.appSetting.upsert({
      where: { key: "sso.entraIdClientSecret" },
      update: { value: tamperedPayload() },
      create: {
        key: "sso.entraIdClientSecret",
        category: "sso",
        value: tamperedPayload(),
        isSecret: true,
      },
    });

    await expect(getSsoSecret("entraId")).resolves.toBeNull();
    const configured = await getSsoSecretConfigured();
    expect(configured.entraId).toBe(false);
  });

  it("treats a whitespace-only stored SSO secret as unconfigured", async () => {
    await prisma.appSetting.upsert({
      where: { key: "sso.entraIdClientSecret" },
      update: { value: encryptSecret("   ") },
      create: {
        key: "sso.entraIdClientSecret",
        category: "sso",
        value: encryptSecret("   "),
        isSecret: true,
      },
    });

    await expect(getSsoSecret("entraId")).resolves.toBeNull();
    const configured = await getSsoSecretConfigured();
    expect(configured.entraId).toBe(false);
  });
});

describe("configurable rate limits (integration)", () => {
  it("persists and reads back the portal/recovery rate limits", async () => {
    const current = await getAssessmentSettings();
    await updateAssessmentSettings({
      ...current,
      portalPageLoadsPerMin: 42,
      portalUploadsPerMin: 7,
      portalSubmitPerMin: 9,
      portalPasswordAttemptsPerMin: 3,
      passwordResetPerMin: 2,
      breakGlassPerMin: 20,
    });

    const saved = await getAssessmentSettings();
    expect(saved.portalPageLoadsPerMin).toBe(42);
    expect(saved.portalUploadsPerMin).toBe(7);
    expect(saved.portalSubmitPerMin).toBe(9);
    expect(saved.portalPasswordAttemptsPerMin).toBe(3);
    expect(saved.passwordResetPerMin).toBe(2);
    expect(saved.breakGlassPerMin).toBe(20);
  });

  it("falls back to defaults when the rate limits are unset", async () => {
    await prisma.appSetting.deleteMany({
      where: { key: { startsWith: "assessments." } },
    });
    const defaults = await getAssessmentSettings();
    expect(defaults.portalPageLoadsPerMin).toBe(30);
    expect(defaults.passwordResetPerMin).toBe(1);
    expect(defaults.breakGlassPerMin).toBe(10);
  });

  it("clamps legacy out-of-range scheduling and retention values on read", async () => {
    for (const [key, value] of [
      ["assessments.defaultDueInDays", 999_999],
      ["assessments.escalationAfterDays", 999_999],
      ["assessments.reminderOffsetDays", [7, 999_999]],
      ["assessments.emailLogRetentionDays", 999_999],
    ] as const) {
      await prisma.appSetting.upsert({
        where: { key },
        update: { value: value as Prisma.InputJsonValue },
        create: {
          key,
          category: "assessments",
          value: value as Prisma.InputJsonValue,
        },
      });
    }
    await prisma.appSetting.upsert({
      where: { key: "audit.retentionDays" },
      update: { value: 999_999 },
      create: {
        key: "audit.retentionDays",
        category: "audit",
        value: 999_999,
      },
    });

    const settings = await getAssessmentSettings();
    expect(settings.defaultDueInDays).toBe(3650);
    expect(settings.escalationAfterDays).toBe(3650);
    expect(settings.reminderOffsetDays).toEqual([7, 3650]);
    expect(settings.emailLogRetentionDays).toBe(3650);
    expect(await getEmailLogRetention()).toBe(3650);
    expect(await getAuditRetention()).toBe(3650);

    await prisma.appSetting.upsert({
      where: { key: "audit.retentionDays" },
      update: { value: -5 },
      create: {
        key: "audit.retentionDays",
        category: "audit",
        value: -5,
      },
    });
    expect(await getAuditRetention()).toBe(0);

    await prisma.appSetting.upsert({
      where: { key: "assessments.emailLogRetentionDays" },
      update: { value: -5 },
      create: {
        key: "assessments.emailLogRetentionDays",
        category: "assessments",
        value: -5,
      },
    });
    expect((await getAssessmentSettings()).emailLogRetentionDays).toBe(0);
    expect(await getEmailLogRetention()).toBe(0);

    await prisma.appSetting.upsert({
      where: { key: "assessments.emailLogRetentionDays" },
      update: { value: 1.9 },
      create: {
        key: "assessments.emailLogRetentionDays",
        category: "assessments",
        value: 1.9,
      },
    });
    expect((await getAssessmentSettings()).emailLogRetentionDays).toBe(1);
    expect(await getEmailLogRetention()).toBe(1);
  });

  it("persists only the assessment setting keys supplied", async () => {
    await prisma.appSetting.deleteMany({
      where: { key: { startsWith: "assessments." } },
    });
    await updateAssessmentSettings({ loginRateLimitPerMin: 8 });

    const rows = await prisma.appSetting.findMany({
      where: { category: "assessments" },
      select: { key: true },
    });
    expect(rows.map((row) => row.key)).toEqual([
      "assessments.loginRateLimitPerMin",
    ]);

    await updateAssessmentSettings({
      loginRateLimitPerMin: undefined,
      sessionTimeoutMinutes: 25,
    });
    const merged = await getAssessmentSettings();
    expect(merged.loginRateLimitPerMin).toBe(8);
    expect(merged.sessionTimeoutMinutes).toBe(25);
  });

  it("clears cached pre-auth rate limits after settings writes", async () => {
    rememberRateLimitConfig("portalUploadsPerMin", 77);
    rememberRateLimitConfig("trustDownloadsPerMin", 55);
    expect(getCachedRateLimitConfig("portalUploadsPerMin", 10)).toBe(77);
    expect(getCachedRateLimitConfig("trustDownloadsPerMin", 30)).toBe(55);

    await updateAssessmentSettings({ portalUploadsPerMin: 7 });
    expect(getCachedRateLimitConfig("portalUploadsPerMin", 10)).toBe(10);
    expect(getCachedRateLimitConfig("trustDownloadsPerMin", 30)).toBe(30);

    rememberRateLimitConfig("trustDownloadsPerMin", 55);
    const current = await getTrustCenterSettings();
    await updateTrustCenterSettings({ ...current, downloadsPerMin: 9 });
    expect(getCachedRateLimitConfig("trustDownloadsPerMin", 30)).toBe(30);
  });
});

describe("appearance settings persistence (integration)", () => {
  it("persists and reads back appearance settings", async () => {
    await updateAppearanceSettings({
      primaryHex: "#3b82f6",
      secondaryHex: "#f59e0b",
      logoKey: "test-logo-key",
      borderRadius: 10,
      pageWidth: "wide",
    });

    const appearance = await getAppearanceSettings();
    expect(appearance.primaryHex).toBe("#3b82f6");
    expect(appearance.secondaryHex).toBe("#f59e0b");
    expect(appearance.logoKey).toBe("test-logo-key");
    expect(appearance.pageWidth).toBe("wide");
  });

  it("returns empty defaults when appearance is not configured", async () => {
    await updateAppearanceSettings({
      primaryHex: "",
      secondaryHex: "",
      logoKey: "",
      borderRadius: 10,
      pageWidth: "constrained",
    });

    const appearance = await getAppearanceSettings();
    expect(appearance.primaryHex).toBe("");
    expect(appearance.secondaryHex).toBe("");
    expect(appearance.logoKey).toBe("");
  });
});

describe("update settings persistence (integration)", () => {
  it("persists and reads back update-check state", async () => {
    await updateUpdateSettings({
      enabled: false,
      latestVersion: "1.8.0",
      releaseUrl: "https://github.com/mitchelljfranklin/mitch-risk/releases",
      checkedAt: "2026-12-04T00:00:00.000Z",
      lastError: "Unable to check for updates.",
    });

    const saved = await getUpdateSettings();
    expect(saved.enabled).toBe(false);
    expect(saved.latestVersion).toBe("1.8.0");
    expect(saved.releaseUrl).toBe(
      "https://github.com/mitchelljfranklin/mitch-risk/releases",
    );
    expect(saved.checkedAt).toBe("2026-12-04T00:00:00.000Z");
    expect(saved.lastError).toBe("Unable to check for updates.");
  });

  it("updates only provided fields so concurrent writes do not clobber each other", async () => {
    await updateUpdateSettings({
      enabled: true,
      latestVersion: "1.8.0",
      releaseUrl: "https://github.com/mitchelljfranklin/mitch-risk/releases",
      checkedAt: "2026-12-04T00:00:00.000Z",
      lastError: "",
    });

    await updateUpdateSettings({ enabled: false });
    let saved = await getUpdateSettings();
    expect(saved.enabled).toBe(false);
    expect(saved.latestVersion).toBe("1.8.0");
    expect(saved.checkedAt).toBe("2026-12-04T00:00:00.000Z");

    await updateUpdateSettings({
      latestVersion: "1.9.0",
      checkedAt: "2026-12-05T00:00:00.000Z",
    });
    saved = await getUpdateSettings();
    expect(saved.enabled).toBe(false);
    expect(saved.latestVersion).toBe("1.9.0");
    expect(saved.releaseUrl).toBe(
      "https://github.com/mitchelljfranklin/mitch-risk/releases",
    );
    expect(saved.checkedAt).toBe("2026-12-05T00:00:00.000Z");
  });

  it("defaults automatic checks to enabled when unset", async () => {
    await prisma.appSetting.deleteMany({
      where: { key: { startsWith: "updates." } },
    });

    const defaults = await getUpdateSettings();
    expect(defaults.enabled).toBe(true);
    expect(defaults.latestVersion).toBe("");
    expect(defaults.checkedAt).toBe("");
  });
});

describe("storage test result persistence (integration)", () => {
  it("persists a valid result and rejects malformed stored values", async () => {
    const existing = await prisma.appSetting.findUnique({
      where: { key: "storage.lastTest" },
    });
    try {
      await prisma.appSetting.deleteMany({
        where: { key: "storage.lastTest" },
      });
      expect(await getStorageTestResult()).toBeNull();

      const testedAt = "2026-12-31T10:00:00.000Z";
      await saveStorageTestResult({ ok: true, testedAt, provider: "s3" });
      await expect(getStorageTestResult()).resolves.toEqual({
        ok: true,
        testedAt,
        provider: "s3",
      });

      await prisma.appSetting.upsert({
        where: { key: "storage.lastTest" },
        update: { value: { ok: "yes", testedAt, provider: "s3" } },
        create: {
          key: "storage.lastTest",
          category: "storage",
          value: { ok: "yes", testedAt, provider: "s3" },
        },
      });
      expect(await getStorageTestResult()).toBeNull();
    } finally {
      if (existing) {
        await prisma.appSetting.upsert({
          where: { key: "storage.lastTest" },
          update: {
            category: existing.category,
            value: existing.value as Prisma.InputJsonValue,
            isSecret: existing.isSecret,
          },
          create: {
            key: existing.key,
            category: existing.category,
            value: existing.value as Prisma.InputJsonValue,
            isSecret: existing.isSecret,
          },
        });
      } else {
        await prisma.appSetting.deleteMany({
          where: { key: "storage.lastTest" },
        });
      }
    }
  });
});

describe("trust center settings persistence (integration)", () => {
  it("persists and reads back trust center settings", async () => {
    await updateTrustCenterSettings({
      enabled: true,
      intro: "Our security commitment",
      contactEmail: "security@example.test",
      includeInInvites: true,
      pageLoadsPerMin: 30,
      downloadsPerMin: 30,
    });

    const saved = await getTrustCenterSettings();
    expect(saved.enabled).toBe(true);
    expect(saved.intro).toBe("Our security commitment");
    expect(saved.contactEmail).toBe("security@example.test");
    expect(saved.includeInInvites).toBe(true);
  });

  it("self-heals to defaults when trust center settings are unset", async () => {
    await prisma.appSetting.deleteMany({
      where: { key: { startsWith: "trustcenter." } },
    });

    const defaults = await getTrustCenterSettings();
    expect(defaults.enabled).toBe(false);
    expect(defaults.intro).toBe("");
    expect(defaults.contactEmail).toBe("");
    expect(defaults.includeInInvites).toBe(false);
  });
});
