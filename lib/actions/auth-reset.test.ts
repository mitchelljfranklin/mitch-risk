import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  afterCallbacks: [] as Array<() => Promise<void> | void>,
  findUserByEmail: vi.fn(),
  createPasswordResetToken: vi.fn(),
  sendEmail: vi.fn(),
  getOrganizationSettings: vi.fn(),
  getAssessmentSettings: vi.fn(),
  getClientIp: vi.fn(),
  getTranslations: vi.fn(),
}));

vi.mock("next/server", () => ({
  after: vi.fn((callback: () => Promise<void> | void) => {
    mocks.afterCallbacks.push(callback);
  }),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));

vi.mock("@/lib/auth", () => ({
  signOut: vi.fn(),
}));

vi.mock("@/lib/client-ip", () => ({
  getClientIp: mocks.getClientIp,
}));

vi.mock("@/lib/db/users", () => ({
  createPasswordResetToken: mocks.createPasswordResetToken,
  consumeResetToken: vi.fn(),
  findUserByEmail: mocks.findUserByEmail,
  findValidResetToken: vi.fn(),
  hasLocalPassword: (passwordHash: string) =>
    (passwordHash ?? "").trim().length > 0,
  resetUserPassword: vi.fn(),
}));

vi.mock("@/lib/db/audit", () => ({
  logAudit: vi.fn(),
  AUDIT_ACTIONS: { RESET_PASSWORD: "RESET_PASSWORD" },
}));
vi.mock("@/lib/email/mailer", () => ({
  sendEmail: mocks.sendEmail,
}));

vi.mock("@/lib/env", () => ({
  env: { APP_URL: "http://localhost:3000" },
}));

vi.mock("@/lib/settings", () => ({
  getAssessmentSettings: mocks.getAssessmentSettings,
  getOrganizationSettings: mocks.getOrganizationSettings,
}));

import { sendResetEmailAction } from "@/lib/actions/auth";
import { resetRateLimitStore } from "@/lib/rate-limit";

function forgotForm(email: string): FormData {
  const formData = new FormData();
  formData.set("email", email);
  return formData;
}

async function runScheduledCallbacks(): Promise<void> {
  for (const callback of mocks.afterCallbacks.splice(0)) {
    await callback();
  }
}

beforeEach(() => {
  resetRateLimitStore();
  for (const entry of Object.values(mocks)) {
    if (Array.isArray(entry)) {
      entry.splice(0);
    } else {
      entry.mockReset();
    }
  }
  mocks.getTranslations.mockResolvedValue((key: string) => key);
  mocks.getClientIp.mockReturnValue("203.0.113.10");
  mocks.getAssessmentSettings.mockResolvedValue({ passwordResetPerMin: 1 });
  mocks.getOrganizationSettings.mockResolvedValue({ name: "Acme" });
  mocks.createPasswordResetToken.mockResolvedValue("reset-token");
  mocks.sendEmail.mockResolvedValue({
    ok: true,
    subject: "Password reset",
    notificationLogId: "log-1",
  });
});

afterEach(() => {
  resetRateLimitStore();
});

describe("sendResetEmailAction timing and work", () => {
  it("returns before reset token creation and email delivery run", async () => {
    mocks.findUserByEmail.mockResolvedValue({
      id: "user-1",
      email: "user@example.test",
      passwordHash: "hashed-password",
    });

    const result = await sendResetEmailAction(
      undefined,
      forgotForm("user@example.test"),
    );

    expect(result).toEqual({ ok: true, message: "sent" });
    expect(mocks.afterCallbacks).toHaveLength(1);
    expect(mocks.createPasswordResetToken).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();

    await runScheduledCallbacks();

    expect(mocks.createPasswordResetToken).toHaveBeenCalledWith("user-1");
    expect(mocks.sendEmail).toHaveBeenCalledWith("user@example.test", "reset", {
      appName: "Acme",
      resetUrl: "http://localhost:3000/reset-password#token=reset-token",
      expiresIn: "1 hour",
    });
  });

  it("returns the same message without scheduling work for unknown or SSO-only accounts", async () => {
    mocks.findUserByEmail.mockResolvedValueOnce(null);
    const unknownResult = await sendResetEmailAction(
      undefined,
      forgotForm("missing@example.test"),
    );
    expect(unknownResult).toEqual({ ok: true, message: "sent" });

    resetRateLimitStore();
    mocks.getClientIp.mockReturnValue("203.0.113.11");
    mocks.findUserByEmail.mockResolvedValueOnce({
      id: "sso-1",
      email: "sso@example.test",
      passwordHash: "",
    });
    const ssoResult = await sendResetEmailAction(
      undefined,
      forgotForm("sso@example.test"),
    );
    expect(ssoResult).toEqual({ ok: true, message: "sent" });
    expect(mocks.afterCallbacks).toEqual([]);
    expect(mocks.createPasswordResetToken).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("rate-limits a target email across rotating client IPs", async () => {
    mocks.findUserByEmail.mockResolvedValue({
      id: "user-1",
      email: "target@example.test",
      passwordHash: "hashed-password",
    });

    const first = await sendResetEmailAction(
      undefined,
      forgotForm("target@example.test"),
    );
    expect(first).toEqual({ ok: true, message: "sent" });

    mocks.getClientIp.mockReturnValue("203.0.113.99");
    const second = await sendResetEmailAction(
      undefined,
      forgotForm("target@example.test"),
    );
    expect(second).toEqual({ ok: false, message: "rateLimited" });
    expect(mocks.afterCallbacks).toHaveLength(1);
  });

  it("returns the per-IP guard as an error response", async () => {
    mocks.findUserByEmail.mockResolvedValue({
      id: "user-1",
      email: "target@example.test",
      passwordHash: "hashed-password",
    });
    mocks.getClientIp.mockReturnValue("203.0.113.50");
    for (let attempt = 0; attempt < 10; attempt++) {
      const result = await sendResetEmailAction(
        undefined,
        forgotForm(`user-${attempt}@example.test`),
      );
      expect(result).toEqual({ ok: true, message: "sent" });
    }
    const limited = await sendResetEmailAction(
      undefined,
      forgotForm("another@example.test"),
    );
    expect(limited).toEqual({ ok: false, message: "rateLimited" });
  });
});
