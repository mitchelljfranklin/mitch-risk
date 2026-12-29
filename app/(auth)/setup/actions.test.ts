import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  countUsers: vi.fn(),
  createFirstAdmin: vi.fn(),
  ensureSystemRoles: vi.fn(),
  getRoleByName: vi.fn(),
  signIn: vi.fn(),
}));

vi.mock("next-auth", () => ({
  AuthError: class AuthError extends Error {},
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/auth", () => ({
  signIn: mocks.signIn,
}));

vi.mock("@/lib/db/users", () => ({
  countUsers: mocks.countUsers,
  createFirstAdmin: mocks.createFirstAdmin,
}));

vi.mock("@/lib/db/roles", () => ({
  ensureSystemRoles: mocks.ensureSystemRoles,
  getRoleByName: mocks.getRoleByName,
}));

import { AuthError } from "next-auth";

import { createInitialAdmin } from "@/app/(auth)/setup/actions";

function setupForm(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  formData.set("name", "First Admin");
  formData.set("email", "admin@example.test");
  formData.set("password", "valid-password-12345");
  for (const [key, value] of Object.entries(overrides)) {
    formData.set(key, value);
  }
  return formData;
}

describe("createInitialAdmin", () => {
  beforeEach(() => {
    mocks.countUsers.mockReset().mockResolvedValue(0);
    mocks.createFirstAdmin.mockReset().mockResolvedValue(true);
    mocks.ensureSystemRoles.mockReset().mockResolvedValue(undefined);
    mocks.getRoleByName.mockReset().mockResolvedValue({ id: "admin-role" });
    mocks.signIn.mockReset().mockResolvedValue(undefined);
  });

  it("rejects setup once a user already exists", async () => {
    mocks.countUsers.mockResolvedValue(1);
    await expect(createInitialAdmin(undefined, setupForm())).resolves.toEqual({
      error: "alreadyDone",
    });
    expect(mocks.createFirstAdmin).not.toHaveBeenCalled();
  });

  it("validates the submitted admin fields", async () => {
    await expect(
      createInitialAdmin(
        undefined,
        setupForm({ email: "not-an-email", password: "short" }),
      ),
    ).resolves.toEqual({ error: "invalid" });
    expect(mocks.ensureSystemRoles).not.toHaveBeenCalled();
  });

  it("returns a role error when the Admin role is unavailable", async () => {
    mocks.getRoleByName.mockResolvedValue(null);
    await expect(createInitialAdmin(undefined, setupForm())).resolves.toEqual({
      error: "roleError",
    });
    expect(mocks.createFirstAdmin).not.toHaveBeenCalled();
  });

  it("handles losing the atomic first-admin race", async () => {
    mocks.createFirstAdmin.mockResolvedValue(false);
    await expect(createInitialAdmin(undefined, setupForm())).resolves.toEqual({
      error: "alreadyDone",
    });
    expect(mocks.signIn).not.toHaveBeenCalled();
  });

  it("creates the first admin and signs them in", async () => {
    await expect(
      createInitialAdmin(undefined, setupForm()),
    ).resolves.toBeUndefined();
    expect(mocks.ensureSystemRoles).toHaveBeenCalledTimes(1);
    expect(mocks.createFirstAdmin).toHaveBeenCalledWith({
      name: "First Admin",
      email: "admin@example.test",
      password: "valid-password-12345",
      roleId: "admin-role",
    });
    expect(mocks.signIn).toHaveBeenCalledWith("credentials", {
      email: "admin@example.test",
      password: "valid-password-12345",
      redirectTo: "/",
    });
  });

  it("reports when the admin was created but automatic sign-in failed", async () => {
    mocks.signIn.mockRejectedValue(new AuthError("CredentialsSignin"));
    await expect(createInitialAdmin(undefined, setupForm())).resolves.toEqual({
      error: "createdSignIn",
    });
    expect(mocks.createFirstAdmin).toHaveBeenCalledTimes(1);
  });
});
