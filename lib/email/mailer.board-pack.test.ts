import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  notificationLogCreate: vi.fn().mockResolvedValue({ id: "log-bp-1" }),
  notificationLogUpdate: vi.fn().mockResolvedValue({}),
  sendMail: vi.fn().mockResolvedValue({}),
  smtpHost: "smtp.test",
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    appSetting: {
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue({}),
    },
    notificationLog: {
      create: mocks.notificationLogCreate,
      update: mocks.notificationLogUpdate,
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
    smtpUser: "",
    fromAddress: "from@test",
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
  getAuditRetention: vi.fn(async () => 0),
}));

import { sendBoardPackEmail } from "@/lib/email/mailer";

describe("sendBoardPackEmail", () => {
  beforeEach(() => {
    mocks.sendMail.mockClear();
    mocks.notificationLogCreate.mockClear();
    mocks.notificationLogUpdate.mockClear();
    mocks.smtpHost = "smtp.test";
  });

  it("sends the PDF as an attachment and logs the board pack", async () => {
    const pdf = Buffer.from("%PDF-1.7 test");
    const result = await sendBoardPackEmail("board@example.test", pdf, {
      filename: "portfolio-board-pack-2026-01-15.pdf",
      date: "2026-01-15",
    });

    expect(result.ok).toBe(true);
    expect(result.subject).toContain("2026-01-15");
    expect(mocks.notificationLogCreate).toHaveBeenCalledTimes(1);
    const logEntry = mocks.notificationLogCreate.mock.calls[0]?.[0]?.data;
    expect(logEntry.type).toBe("BOARD_PACK");
    expect(logEntry.sentTo).toBe("board@example.test");
    expect(logEntry.status).toBe("SENT");
    const sent = mocks.sendMail.mock.calls[0]?.[0];
    expect(sent.to).toBe("board@example.test");
    expect(sent.attachments?.[0]?.content).toBe(pdf);
    expect(sent.attachments?.[0]?.contentType).toBe("application/pdf");
    expect(sent.attachments?.[0]?.filename).toBe(
      "portfolio-board-pack-2026-01-15.pdf",
    );
    expect(mocks.notificationLogUpdate).toHaveBeenCalledWith({
      where: { id: "log-bp-1" },
      data: {
        status: "SENT",
        errorMessage: null,
        sentAt: expect.any(Date),
      },
    });
  });

  it("marks the log failed when SMTP is not configured", async () => {
    mocks.smtpHost = "";
    const result = await sendBoardPackEmail(
      "board@example.test",
      Buffer.from("%PDF"),
      { filename: "pack.pdf", date: "2026-01-15" },
    );

    expect(result.ok).toBe(false);
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.notificationLogUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "log-bp-1" },
        data: expect.objectContaining({ status: "FAILED" }),
      }),
    );
  });
});
