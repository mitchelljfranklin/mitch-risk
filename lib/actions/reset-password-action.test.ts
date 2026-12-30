import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTranslations: vi.fn(),
  resetPasswordUsingToken: vi.fn(),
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
  hasLocalPassword: vi.fn(),
  markUserActive: vi.fn(),
  resetPasswordUsingToken: mocks.resetPasswordUsingToken,
}));
vi.mock("@/lib/email/mailer", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "http://localhost:3000" } }));
vi.mock("@/lib/settings", () => ({
  getAssessmentSettings: vi.fn(),
  getOrganizationSettings: vi.fn(),
}));

import { resetPasswordAction } from "@/lib/actions/auth";

beforeEach(() => {
  mocks.getTranslations.mockReset().mockResolvedValue((key: string) => key);
  mocks.resetPasswordUsingToken.mockReset();
  mocks.redirect.mockReset();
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
});
