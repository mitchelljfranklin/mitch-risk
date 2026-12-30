import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  getCurrentUser: vi.fn(),
  signOut: vi.fn(),
  findUserByEmail: vi.fn(),
  getUserPasswordHash: vi.fn(),
  updateUserDisplayName: vi.fn(),
  updateUserProfileDetails: vi.fn(),
  logAudit: vi.fn(),
  getAssessmentSettings: vi.fn(),
  getTranslations: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  getCurrentUser: mocks.getCurrentUser,
  signOut: mocks.signOut,
}));

vi.mock("@/lib/db/users", () => ({
  findUserByEmail: mocks.findUserByEmail,
  getUserPasswordHash: mocks.getUserPasswordHash,
  hasLocalPassword: (passwordHash: string) =>
    (passwordHash ?? "").trim().length > 0,
  updateUserDisplayName: mocks.updateUserDisplayName,
  updateUserProfileDetails: mocks.updateUserProfileDetails,
}));

vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: { UPDATE_PROFILE: "UPDATE_PROFILE" },
}));

vi.mock("@/lib/settings", () => ({
  getAssessmentSettings: mocks.getAssessmentSettings,
}));

import { updateProfileAction } from "@/lib/actions/profile";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { Prisma } from "../../prisma/generated/prisma/client";

const CURRENT_PASSWORD = "current-password-12345";
const PASSWORD_HASH = bcrypt.hashSync(CURRENT_PASSWORD, 4);

function profileForm(
  currentPassword: string,
  overrides: { name?: string; email?: string } = {},
): FormData {
  const formData = new FormData();
  formData.set("name", overrides.name ?? "Test User");
  formData.set("email", overrides.email ?? "test@example.test");
  formData.set("currentPassword", currentPassword);
  formData.set("newPassword", "");
  formData.set("confirmNewPassword", "");
  return formData;
}

beforeEach(() => {
  resetRateLimitStore();
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.requirePermission.mockResolvedValue({
    id: "user-1",
    permissions: ["profile:view"],
  });
  mocks.getCurrentUser.mockResolvedValue({
    id: "user-1",
    name: "Test User",
    email: "test@example.test",
  });
  mocks.getUserPasswordHash.mockResolvedValue(PASSWORD_HASH);
  mocks.getAssessmentSettings.mockResolvedValue({
    loginRateLimitPerMin: 2,
  });
  mocks.getTranslations.mockResolvedValue((key: string) => key);
  mocks.updateUserProfileDetails.mockResolvedValue(undefined);
  mocks.logAudit.mockResolvedValue(undefined);
  mocks.signOut.mockResolvedValue(undefined);
});

describe("updateProfileAction", () => {
  it("rate-limits repeated current-password guesses", async () => {
    const first = await updateProfileAction(
      undefined,
      profileForm("wrong-password-1"),
    );
    expect(first).toMatchObject({
      ok: false,
      field: "currentPassword",
      message: "errors.currentPasswordIncorrect",
    });

    const second = await updateProfileAction(
      undefined,
      profileForm("wrong-password-2"),
    );
    expect(second).toMatchObject({
      ok: false,
      field: "currentPassword",
      message: "errors.currentPasswordIncorrect",
    });

    const limited = await updateProfileAction(
      undefined,
      profileForm(CURRENT_PASSWORD),
    );
    expect(limited).toMatchObject({
      ok: false,
      field: "currentPassword",
      message: "errors.tooManyAttempts",
    });
    expect(mocks.updateUserProfileDetails).not.toHaveBeenCalled();
  });

  it("updates the profile when the current password is correct", async () => {
    const result = await updateProfileAction(
      undefined,
      profileForm(CURRENT_PASSWORD, { name: "Updated Name" }),
    );

    expect(result).toEqual({ ok: true, message: "errors.success" });
    expect(mocks.updateUserProfileDetails).toHaveBeenCalledWith({
      userId: "user-1",
      name: "Updated Name",
    });
    expect(mocks.logAudit).toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("lets a legacy over-72-byte password authenticate and change to a compliant password", async () => {
    const legacyPassword = "l".repeat(80);
    mocks.getUserPasswordHash.mockResolvedValue(
      bcrypt.hashSync(legacyPassword, 4),
    );
    const form = profileForm(legacyPassword);
    form.set("newPassword", "new-valid-password-123");
    form.set("confirmNewPassword", "new-valid-password-123");

    const result = await updateProfileAction(undefined, form);

    expect(result).toEqual({ ok: true, message: "errors.success" });
    expect(mocks.updateUserProfileDetails).toHaveBeenCalledWith({
      userId: "user-1",
      newPassword: "new-valid-password-123",
    });
    expect(mocks.signOut).toHaveBeenCalledWith({
      redirectTo: "/login?updated=1",
    });
  });

  it("maps a concurrent email unique conflict to emailTaken", async () => {
    mocks.findUserByEmail.mockResolvedValueOnce(null);
    mocks.updateUserProfileDetails.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      }),
    );

    const result = await updateProfileAction(
      undefined,
      profileForm(CURRENT_PASSWORD, { email: "taken@example.test" }),
    );

    expect(result).toEqual({
      ok: false,
      message: "errors.emailTaken",
      field: "email",
    });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("keeps profile updates successful when audit logging fails", async () => {
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await updateProfileAction(
        undefined,
        profileForm(CURRENT_PASSWORD, { name: "Updated Name" }),
      );

      expect(result).toEqual({ ok: true, message: "errors.success" });
      expect(mocks.updateUserProfileDetails).toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
