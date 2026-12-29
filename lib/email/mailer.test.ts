import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendMail: vi.fn().mockResolvedValue({}),
  fromAddress: "",
  smtpUser: "",
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    appSetting: {
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue({}),
    },
    notificationLog: {
      create: vi.fn().mockResolvedValue({ id: "log-test-1" }),
      update: vi.fn().mockResolvedValue({}),
    },
  },
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn(() => ({ sendMail: mocks.sendMail })),
  },
}));

vi.mock("@/lib/env", () => ({
  env: { APP_URL: "https://risk.test" },
}));

vi.mock("@/lib/settings", () => ({
  getEmailSettings: vi.fn(async () => ({
    smtpHost: "smtp.test",
    smtpPort: 587,
    smtpUser: mocks.smtpUser,
    fromAddress: mocks.fromAddress,
    fromName: "Test Org",
    smtpPasswordConfigured: false,
  })),
  getEmailTemplateSettings: vi.fn(async () => ({})),
  getOrganizationSettings: vi.fn(async () => ({
    name: "Test Org",
    supportEmail: "",
    defaultLocale: "en",
  })),
  getTrustCenterSettings: vi.fn(async () => ({ enabled: false })),
  getEmailSecret: vi.fn(async () => null),
}));

import { sendTestEmail } from "@/lib/email/mailer";

describe("sendTestEmail", () => {
  beforeEach(() => {
    mocks.sendMail.mockClear();
    mocks.fromAddress = "";
    mocks.smtpUser = "";
  });

  it("falls back to the APP_URL-derived sender when no sender is configured", async () => {
    const result = await sendTestEmail("admin@example.test");

    expect(result.ok).toBe(true);
    expect(mocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "Test Org <noreply@risk.test>",
        to: "admin@example.test",
      }),
    );
  });

  it("prefers the configured from address", async () => {
    mocks.fromAddress = "security@example.test";
    const result = await sendTestEmail("admin@example.test");

    expect(result.ok).toBe(true);
    expect(mocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "Test Org <security@example.test>",
      }),
    );
  });
});
