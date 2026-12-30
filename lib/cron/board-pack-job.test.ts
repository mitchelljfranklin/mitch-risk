import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBoardPackSettings: vi.fn(),
  getBoardPackLastSentOn: vi.fn(),
  setBoardPackLastSentOn: vi.fn(),
  getEmailSettings: vi.fn(),
  getOrganizationSettings: vi.fn(),
  sendBoardPackEmail: vi.fn(),
  generatePortfolioPdfForLocale: vi.fn(),
}));

vi.mock("@/lib/settings", () => ({
  getAppearanceSettings: vi.fn(),
  getAssessmentSettings: vi.fn(),
  getBoardPackLastSentOn: mocks.getBoardPackLastSentOn,
  getBoardPackSettings: mocks.getBoardPackSettings,
  getEmailSettings: mocks.getEmailSettings,
  getOrganizationSettings: mocks.getOrganizationSettings,
  getAuditRetention: vi.fn(),
  getEmailLogRetention: vi.fn(),
  getUpdateSettings: vi.fn(),
  setBoardPackLastSentOn: mocks.setBoardPackLastSentOn,
}));

vi.mock("@/lib/email/mailer", () => ({
  sendEmail: vi.fn(),
  sendBoardPackEmail: mocks.sendBoardPackEmail,
}));

vi.mock("@/lib/portfolio-report", () => ({
  generatePortfolioPdfForLocale: mocks.generatePortfolioPdfForLocale,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    notificationLog: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}));

vi.mock("@/lib/db/assessments", () => ({
  createAssessment: vi.fn(),
  sendAssessment: vi.fn(),
}));

vi.mock("@/lib/scoring-recovery", () => ({
  retryPendingScoringRescore: vi.fn(),
}));

vi.mock("@/lib/db/certifications", () => ({
  listCertificationsExpiringOn: vi.fn(),
}));

vi.mock("@/lib/storage", () => ({ storage: {} }));
vi.mock("@/lib/storage/orphan-sweep", () => ({ findOrphanFileKeys: vi.fn() }));
vi.mock("@/lib/tokens", () => ({ decryptAccessToken: vi.fn() }));
vi.mock("@/lib/updates", () => ({
  runUpdateCheck: vi.fn(),
  UPDATE_CHECK_INTERVAL_MS: 0,
}));
vi.mock("@/lib/webhooks", () => ({ dispatchWebhook: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { runBoardPackJob } from "@/lib/cron/run-jobs";

const dueSettings = {
  enabled: true,
  recipients: "a@example.test, b@example.test",
  frequency: "weekly" as const,
  dayOfWeek: 1,
  dayOfMonth: 15,
};
// 2026-01-05 is a Monday.
const dueDate = new Date("2026-01-05T08:00:00Z");

describe("runBoardPackJob", () => {
  beforeEach(() => {
    mocks.getBoardPackSettings.mockReset();
    mocks.getBoardPackLastSentOn.mockReset();
    mocks.setBoardPackLastSentOn.mockReset();
    mocks.getEmailSettings.mockReset();
    mocks.getEmailSettings.mockResolvedValue({
      smtpHost: "smtp.example.test",
    });
    mocks.getOrganizationSettings.mockReset();
    mocks.sendBoardPackEmail.mockReset();
    mocks.generatePortfolioPdfForLocale.mockReset();
    vi.mocked(prisma.notificationLog.findMany).mockReset();
    vi.mocked(prisma.notificationLog.findMany).mockResolvedValue([]);
  });

  it("generates the portfolio PDF and emails each recipient once due", async () => {
    mocks.getBoardPackSettings.mockResolvedValue(dueSettings);
    mocks.getBoardPackLastSentOn.mockResolvedValue("");
    mocks.getOrganizationSettings.mockResolvedValue({
      name: "Test",
      supportEmail: "",
      defaultLocale: "en",
    });
    mocks.generatePortfolioPdfForLocale.mockResolvedValue(Buffer.from("%PDF"));
    mocks.sendBoardPackEmail.mockResolvedValue({
      ok: true,
      subject: "Board pack",
      notificationLogId: "log-1",
    });

    const sent = await runBoardPackJob(dueDate);

    expect(sent).toBe(2);
    expect(mocks.generatePortfolioPdfForLocale).toHaveBeenCalledWith("en", {
      includeAssessmentData: true,
      includeFailedEmails: false,
    });
    expect(mocks.sendBoardPackEmail).toHaveBeenCalledTimes(2);
    expect(mocks.setBoardPackLastSentOn).toHaveBeenCalledWith("2026-01-05");
  });

  it("does nothing when the schedule is not due or already sent", async () => {
    mocks.getBoardPackSettings.mockResolvedValue(dueSettings);
    mocks.getBoardPackLastSentOn.mockResolvedValue("2026-01-05");

    expect(await runBoardPackJob(dueDate)).toBeNull();
    expect(mocks.generatePortfolioPdfForLocale).not.toHaveBeenCalled();

    mocks.getBoardPackSettings.mockResolvedValue({
      ...dueSettings,
      enabled: false,
    });
    mocks.getBoardPackLastSentOn.mockResolvedValue("");
    expect(await runBoardPackJob(dueDate)).toBeNull();
  });

  it("does not mark the day sent when any recipient fails", async () => {
    mocks.getBoardPackSettings.mockResolvedValue(dueSettings);
    mocks.getBoardPackLastSentOn.mockResolvedValue("");
    mocks.getOrganizationSettings.mockResolvedValue({
      name: "Test",
      supportEmail: "",
      defaultLocale: "en",
    });
    mocks.generatePortfolioPdfForLocale.mockResolvedValue(Buffer.from("%PDF"));
    mocks.sendBoardPackEmail
      .mockResolvedValueOnce({
        ok: true,
        subject: "Board pack",
        notificationLogId: "log-1",
      })
      .mockResolvedValueOnce({
        ok: false,
        subject: "Board pack",
        notificationLogId: "log-2",
      });

    await expect(runBoardPackJob(dueDate)).rejects.toThrow(
      "1 board pack email(s) failed to send",
    );
    expect(mocks.setBoardPackLastSentOn).not.toHaveBeenCalled();
  });

  it("retries only recipients not already delivered today", async () => {
    mocks.getBoardPackSettings.mockResolvedValue(dueSettings);
    mocks.getBoardPackLastSentOn.mockResolvedValue("");
    vi.mocked(prisma.notificationLog.findMany).mockResolvedValueOnce([
      { sentTo: "a@example.test" },
    ] as never);
    mocks.getOrganizationSettings.mockResolvedValue({
      name: "Test",
      supportEmail: "",
      defaultLocale: "en",
    });
    mocks.generatePortfolioPdfForLocale.mockResolvedValue(Buffer.from("%PDF"));
    mocks.sendBoardPackEmail.mockResolvedValue({
      ok: true,
      subject: "Board pack",
      notificationLogId: "log-2",
    });

    const sent = await runBoardPackJob(dueDate);

    expect(sent).toBe(1);
    expect(mocks.sendBoardPackEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendBoardPackEmail).toHaveBeenCalledWith(
      "b@example.test",
      expect.any(Buffer),
      expect.objectContaining({ date: "2026-01-05" }),
    );
    expect(mocks.setBoardPackLastSentOn).toHaveBeenCalledWith("2026-01-05");
  });

  it("does not generate a PDF or send when SMTP is not configured", async () => {
    mocks.getBoardPackSettings.mockResolvedValue(dueSettings);
    mocks.getBoardPackLastSentOn.mockResolvedValue("");
    mocks.getEmailSettings.mockResolvedValue({ smtpHost: "" });
    mocks.getOrganizationSettings.mockResolvedValue({
      name: "Test",
      supportEmail: "",
      defaultLocale: "en",
    });

    expect(await runBoardPackJob(dueDate)).toBeNull();
    expect(mocks.generatePortfolioPdfForLocale).not.toHaveBeenCalled();
    expect(mocks.sendBoardPackEmail).not.toHaveBeenCalled();
    expect(mocks.setBoardPackLastSentOn).not.toHaveBeenCalled();
  });

  it("uses the caller-provided SMTP state without re-querying settings", async () => {
    mocks.getBoardPackSettings.mockResolvedValue(dueSettings);
    mocks.getBoardPackLastSentOn.mockResolvedValue("");
    mocks.getOrganizationSettings.mockResolvedValue({
      name: "Test",
      supportEmail: "",
      defaultLocale: "en",
    });
    mocks.generatePortfolioPdfForLocale.mockResolvedValue(Buffer.from("%PDF"));
    mocks.sendBoardPackEmail.mockResolvedValue({
      ok: true,
      subject: "Board pack",
      notificationLogId: "log-1",
    });

    const sent = await runBoardPackJob(dueDate, { smtpConfigured: true });

    expect(sent).toBe(2);
    expect(mocks.getEmailSettings).not.toHaveBeenCalled();
  });

  it("stops sending remaining recipients when the lease guard turns false", async () => {
    mocks.getBoardPackSettings.mockResolvedValue(dueSettings);
    mocks.getBoardPackLastSentOn.mockResolvedValue("");
    mocks.getOrganizationSettings.mockResolvedValue({
      name: "Test",
      supportEmail: "",
      defaultLocale: "en",
    });
    mocks.generatePortfolioPdfForLocale.mockResolvedValue(Buffer.from("%PDF"));
    mocks.sendBoardPackEmail.mockResolvedValue({
      ok: true,
      subject: "Board pack",
      notificationLogId: "log-1",
    });
    let checks = 0;

    const sent = await runBoardPackJob(dueDate, {
      shouldContinue: () => {
        checks += 1;
        return checks <= 1;
      },
    });

    expect(sent).toBe(1);
    expect(mocks.sendBoardPackEmail).toHaveBeenCalledTimes(1);
    expect(mocks.setBoardPackLastSentOn).not.toHaveBeenCalled();
  });

  it("does not mark the day sent when PDF generation fails", async () => {
    mocks.getBoardPackSettings.mockResolvedValue(dueSettings);
    mocks.getBoardPackLastSentOn.mockResolvedValue("");
    mocks.getOrganizationSettings.mockResolvedValue({
      name: "Test",
      supportEmail: "",
      defaultLocale: "en",
    });
    mocks.generatePortfolioPdfForLocale.mockRejectedValue(
      new Error("generation failed"),
    );

    await expect(runBoardPackJob(dueDate)).rejects.toThrow("generation failed");
    expect(mocks.setBoardPackLastSentOn).not.toHaveBeenCalled();
  });
});
