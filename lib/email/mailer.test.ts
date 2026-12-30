import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendMail: vi.fn().mockResolvedValue({}),
  fromAddress: "",
  smtpHost: "smtp.test",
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
    smtpHost: mocks.smtpHost,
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

import { sendBoardPackEmail, sendTestEmail } from "@/lib/email/mailer";
import { prisma } from "@/lib/prisma";

describe("sendTestEmail", () => {
  beforeEach(() => {
    mocks.sendMail.mockClear();
    mocks.fromAddress = "";
    mocks.smtpHost = "smtp.test";
    mocks.smtpUser = "";
    vi.mocked(prisma.notificationLog.create).mockReset();
    vi.mocked(prisma.notificationLog.create).mockResolvedValue({
      id: "log-test-1",
    } as never);
    vi.mocked(prisma.notificationLog.update).mockReset();
    vi.mocked(prisma.notificationLog.update).mockResolvedValue({} as never);
    vi.mocked(prisma.notificationLog.updateMany).mockReset();
    vi.mocked(prisma.notificationLog.updateMany).mockResolvedValue({
      count: 1,
    } as never);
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

  it("updates sentAt when a retried log succeeds", async () => {
    const result = await sendTestEmail(
      "admin@example.test",
      undefined,
      "log-retry-1",
    );

    expect(result.ok).toBe(true);
    expect(prisma.notificationLog.update).toHaveBeenCalledWith({
      where: { id: "log-retry-1" },
      data: expect.objectContaining({
        status: "SENT",
        errorMessage: null,
        sentAt: expect.any(Date),
      }),
    });
  });

  it("retries updating the notification log after a transient failure", async () => {
    vi.mocked(prisma.notificationLog.update)
      .mockRejectedValueOnce(new Error("db blip"))
      .mockResolvedValueOnce({} as never);
    const result = await sendTestEmail(
      "admin@example.test",
      undefined,
      "log-retry-2",
    );

    expect(result.ok).toBe(true);
    expect(prisma.notificationLog.update).toHaveBeenCalledTimes(2);
  });

  it("fences reused-log status writes on the retry claim timestamp", async () => {
    const claimedAt = new Date("2026-01-01T00:00:00.000Z");
    const result = await sendTestEmail(
      "admin@example.test",
      undefined,
      "log-retry-fenced",
      claimedAt,
    );

    expect(result.ok).toBe(true);
    expect(prisma.notificationLog.updateMany).toHaveBeenCalledWith({
      where: {
        id: "log-retry-fenced",
        status: "RETRYING",
        sentAt: claimedAt,
      },
      data: expect.objectContaining({
        status: "SENT",
        errorMessage: null,
        sentAt: expect.any(Date),
      }),
    });
    expect(prisma.notificationLog.update).not.toHaveBeenCalled();
  });

  it("updates the reused retry log when SMTP is not configured", async () => {
    const claimedAt = new Date("2026-01-01T00:00:00.000Z");
    mocks.smtpHost = "";
    const result = await sendTestEmail(
      "admin@example.test",
      undefined,
      "log-retry-precheck",
      claimedAt,
    );

    expect(result.ok).toBe(false);
    expect(prisma.notificationLog.updateMany).toHaveBeenCalledWith({
      where: {
        id: "log-retry-precheck",
        status: "RETRYING",
        sentAt: claimedAt,
      },
      data: expect.objectContaining({
        status: "FAILED",
        errorMessage: expect.any(String),
      }),
    });
  });

  it("does not send a board pack when its log cannot be created", async () => {
    vi.mocked(prisma.notificationLog.create).mockRejectedValueOnce(
      new Error("db down"),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await sendBoardPackEmail(
        "board@example.test",
        Buffer.from("%PDF"),
        { filename: "board-pack.pdf", date: "2026-01-05" },
      );
      expect(result).toEqual({
        ok: false,
        subject: expect.any(String),
        notificationLogId: "",
      });
      expect(mocks.sendMail).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
