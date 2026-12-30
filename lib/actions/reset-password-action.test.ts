import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTranslations: vi.fn(),
  findValidResetToken: vi.fn(),
  resetPasswordUsingToken: vi.fn(),
  logAudit: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => null),
  signOut: vi.fn(),
}));
vi.mock("@/lib/db/users", () => ({
  createPasswordResetToken: vi.fn(),
  findUserByEmail: vi.fn(),
  findValidResetToken: mocks.findValidResetToken,
  hasLocalPassword: vi.fn(),
  markUserActive: vi.fn(),
  resetPasswordUsingToken: mocks.resetPasswordUsingToken,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: { RESET_PASSWORD: "RESET_PASSWORD" },
}));
vi.mock("@/lib/email/mailer", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "http://localhost:3000" } }));
vi.mock("@/lib/settings", () => ({
  getAssessmentSettings: vi.fn(),
  getOrganizationSettings: vi.fn(),
}));

import {
  resetPasswordAction,
  validateResetPasswordTokenAction,
} from "@/lib/actions/auth";
import { resetRateLimitStore } from "@/lib/rate-limit";

beforeEach(() => {
  resetRateLimitStore();
  mocks.getTranslations.mockReset().mockResolvedValue((key: string) => key);
  mocks.findValidResetToken.mockReset();
  mocks.resetPasswordUsingToken.mockReset();
  mocks.logAudit.mockReset().mockResolvedValue({ id: "audit-1" });
  mocks.redirect.mockReset();
});

describe("validateResetPasswordTokenAction", () => {
  it("rejects non-string and empty tokens without querying the database", async () => {
    await expect(validateResetPasswordTokenAction(null)).resolves.toEqual({
      status: "missing",
    });
    await expect(validateResetPasswordTokenAction("   ")).resolves.toEqual({
      status: "missing",
    });
    expect(mocks.findValidResetToken).not.toHaveBeenCalled();
  });

  it("rate-limits token validation by client IP and token hash", async () => {
    mocks.findValidResetToken.mockResolvedValue(null);
    for (let attempt = 0; attempt < 30; attempt++) {
      await expect(
        validateResetPasswordTokenAction(`test-token-${attempt}`),
      ).resolves.toEqual({ status: "expired" });
    }
    mocks.findValidResetToken.mockClear();

    await expect(
      validateResetPasswordTokenAction("test-token-31"),
    ).resolves.toEqual({ status: "rateLimited" });
    expect(mocks.findValidResetToken).not.toHaveBeenCalled();

    resetRateLimitStore();
    for (let attempt = 0; attempt < 10; attempt++) {
      await expect(
        validateResetPasswordTokenAction("same-token"),
      ).resolves.toEqual({ status: "expired" });
    }
    await expect(
      validateResetPasswordTokenAction("same-token"),
    ).resolves.toEqual({ status: "rateLimited" });
  });

  it("returns valid email for a live token and expired for an invalid one", async () => {
    mocks.findValidResetToken.mockResolvedValueOnce({
      id: "user-1",
      email: "user@example.test",
    });
    await expect(
      validateResetPasswordTokenAction("id.secret"),
    ).resolves.toEqual({
      status: "valid",
      email: "user@example.test",
    });

    mocks.findValidResetToken.mockResolvedValueOnce(null);
    await expect(
      validateResetPasswordTokenAction("id.expired"),
    ).resolves.toEqual({ status: "expired" });
  });
});

describe("resetPasswordAction form validation", () => {
  it("rejects non-string token fields without calling the reset service", async () => {
    const formData = new FormData();
    formData.set("token", new File(["token"], "token.txt"));
    formData.set("password", "valid-password-12345");
    formData.set("confirmPassword", "valid-password-12345");
    await expect(resetPasswordAction(undefined, formData)).resolves.toEqual({
      ok: false,
      message: "invalidLink",
    });
    expect(mocks.resetPasswordUsingToken).not.toHaveBeenCalled();
  });

  it("rejects non-string password fields as invalid input", async () => {
    const formData = new FormData();
    formData.set("token", "reset-token");
    formData.set("password", new File(["password"], "password.txt"));
    formData.set("confirmPassword", "valid-password-12345");
    await expect(resetPasswordAction(undefined, formData)).resolves.toEqual({
      ok: false,
      message: "invalidPassword",
    });
    expect(mocks.resetPasswordUsingToken).not.toHaveBeenCalled();
  });

  it("rate-limits reset submissions per client IP and token", async () => {
    const validResetForm = (token: string) => {
      const formData = new FormData();
      formData.set("token", token);
      formData.set("password", "valid-password-12345");
      formData.set("confirmPassword", "valid-password-12345");
      return formData;
    };
    mocks.resetPasswordUsingToken.mockResolvedValue(null);
    for (let attempt = 0; attempt < 10; attempt++) {
      await expect(
        resetPasswordAction(undefined, validResetForm(`ip-token-${attempt}`)),
      ).resolves.toEqual({ ok: false, message: "expiredToken" });
    }
    mocks.resetPasswordUsingToken.mockClear();

    await expect(
      resetPasswordAction(undefined, validResetForm("ip-token-11")),
    ).resolves.toEqual({ ok: false, message: "rateLimited" });
    expect(mocks.resetPasswordUsingToken).not.toHaveBeenCalled();

    resetRateLimitStore();
    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(
        resetPasswordAction(undefined, validResetForm("same-token")),
      ).resolves.toEqual({ ok: false, message: "expiredToken" });
    }
    await expect(
      resetPasswordAction(undefined, validResetForm("same-token")),
    ).resolves.toEqual({ ok: false, message: "rateLimited" });
  });

  it("records a RESET_PASSWORD audit entry with reset_link metadata after success", async () => {
    mocks.resetPasswordUsingToken.mockResolvedValueOnce("user-7");
    const formData = new FormData();
    formData.set("token", "reset-token");
    formData.set("password", "valid-password-12345");
    formData.set("confirmPassword", "valid-password-12345");

    await resetPasswordAction(undefined, formData);

    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-7",
      "RESET_PASSWORD",
      "User",
      "user-7",
      { via: "reset_link" },
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/login?reset=1");
  });

  it("completes the password reset when audit logging fails", async () => {
    mocks.resetPasswordUsingToken.mockResolvedValueOnce("user-7");
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const formData = new FormData();
    formData.set("token", "reset-token");
    formData.set("password", "valid-password-12345");
    formData.set("confirmPassword", "valid-password-12345");

    try {
      await resetPasswordAction(undefined, formData);

      expect(mocks.redirect).toHaveBeenCalledWith("/login?reset=1");
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
