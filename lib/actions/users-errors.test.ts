import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  actor: {
    id: "actor-1",
    roleId: "actor-role",
    permissions: [
      "users:manage",
      "settings:manage",
      "security:manage",
      "vendors:view",
    ],
  },
  toggleGuard: vi.fn(),
  changeRoleGuard: vi.fn(),
  deleteGuard: vi.fn(),
  getRole: vi.fn(),
  getUserRoleSummary: vi.fn(),
  getUserDeletionImpact: vi.fn(),
  resetPasswordGuard: vi.fn(),
  createUser: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => mocks.actor),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/db/roles", () => ({ getRole: mocks.getRole }));

vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    CREATE_USER: "CREATE_USER",
    DISABLE_USER: "DISABLE_USER",
    ENABLE_USER: "ENABLE_USER",
    CHANGE_ROLE: "CHANGE_ROLE",
    RESET_PASSWORD: "RESET_PASSWORD",
  },
}));

vi.mock("@/lib/db/users", () => ({
  changeUserRoleWithAdminGuard: mocks.changeRoleGuard,
  createUser: mocks.createUser,
  deleteUserWithAdminGuard: mocks.deleteGuard,
  getUserDeletionImpact: mocks.getUserDeletionImpact,
  getUserRoleSummary: mocks.getUserRoleSummary,
  resetUserPasswordWithAdminGuard: mocks.resetPasswordGuard,
  toggleUserDisabledWithAdminGuard: mocks.toggleGuard,
}));

import {
  addUserAction,
  changeRoleAction,
  deleteUserAction,
  resetPasswordAction,
  toggleUserAction,
} from "@/lib/actions/users";
import { PERMISSIONS } from "@/lib/permissions";

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

async function captureUserError(promise: Promise<unknown>): Promise<string> {
  mocks.redirect.mockClear();
  await expect(promise).rejects.toThrow(/^REDIRECT:\/admin\/users\?/);
  return String(mocks.redirect.mock.calls[0]?.[0] ?? "");
}

beforeEach(() => {
  mocks.toggleGuard.mockReset();
  mocks.changeRoleGuard.mockReset();
  mocks.deleteGuard.mockReset();
  mocks.getRole.mockReset();
  mocks.getUserRoleSummary.mockReset();
  mocks.resetPasswordGuard.mockReset();
  mocks.createUser.mockReset();
  mocks.logAudit.mockReset();
  mocks.revalidatePath.mockReset();
  mocks.redirect.mockClear();
  mocks.getRole.mockResolvedValue({
    id: "role-1",
    permissions: ["vendors:view"],
  });
  mocks.getUserRoleSummary.mockResolvedValue({
    roleId: "role-1",
    passwordHash: "hash",
    role: { name: "Viewer", permissions: ["vendors:view"] },
  });
});

describe("user action failure feedback", () => {
  it("redirects with specific translated messages for guard outcomes", async () => {
    mocks.toggleGuard.mockResolvedValue("lastAdmin");
    const toggleUrl = await captureUserError(
      toggleUserAction(formDataWith({ userId: "target-1", disabled: "true" })),
    );
    expect(toggleUrl).toContain("userError=errors.lastAdmin");
    expect(mocks.toggleGuard).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "target-1",
        disabled: true,
        actorPermissions: mocks.actor.permissions,
        adminPermission: PERMISSIONS.SECURITY_MANAGE,
      }),
    );
    expect(mocks.logAudit).not.toHaveBeenCalled();

    mocks.changeRoleGuard.mockResolvedValue("forbidden");
    const changeUrl = await captureUserError(
      changeRoleAction(formDataWith({ userId: "target-1", roleId: "role-1" })),
    );
    expect(changeUrl).toContain("userError=errors.forbidden");
    expect(mocks.changeRoleGuard).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "target-1",
        roleId: "role-1",
        actorPermissions: mocks.actor.permissions,
        adminPermission: PERMISSIONS.SECURITY_MANAGE,
      }),
    );
    expect(mocks.logAudit).not.toHaveBeenCalled();

    mocks.deleteGuard.mockResolvedValue("notFound");
    const deleteUrl = await captureUserError(
      deleteUserAction(formDataWith({ userId: "target-1" })),
    );
    expect(deleteUrl).toContain("userError=errors.userNotFound");
    expect(mocks.deleteGuard).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "target-1",
        actorPermissions: mocks.actor.permissions,
        adminPermission: PERMISSIONS.SECURITY_MANAGE,
      }),
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("reports an overly long user name as too long rather than required", async () => {
    const result = await addUserAction(
      undefined,
      formDataWith({
        name: "x".repeat(201),
        email: "valid@example.test",
        password: "valid-password-123",
        roleId: "role-1",
      }),
    );

    expect(result).toEqual({
      ok: false,
      message: "errors.nameTooLong",
      field: "name",
    });
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it("keeps user mutations successful when post-commit audit logging fails", async () => {
    mocks.toggleGuard.mockResolvedValue("updated");
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await expect(
        toggleUserAction(
          formDataWith({ userId: "target-1", disabled: "true" }),
        ),
      ).resolves.toBeUndefined();
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/users");
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("reports forbidden and invalid password resets instead of failing silently", async () => {
    mocks.resetPasswordGuard.mockResolvedValue("forbidden");
    const forbiddenUrl = await captureUserError(
      resetPasswordAction(
        formDataWith({ userId: "target-1", password: "valid-password-123" }),
      ),
    );
    expect(forbiddenUrl).toContain("userError=errors.forbidden");
    expect(mocks.resetPasswordGuard).toHaveBeenCalledWith({
      userId: "target-1",
      password: "valid-password-123",
      actorPermissions: mocks.actor.permissions,
    });
    expect(mocks.logAudit).not.toHaveBeenCalled();

    mocks.resetPasswordGuard.mockClear();
    const invalidUrl = await captureUserError(
      resetPasswordAction(
        formDataWith({ userId: "target-1", password: "short" }),
      ),
    );
    expect(invalidUrl).toContain("userError=errors.invalidInput");
    expect(mocks.resetPasswordGuard).not.toHaveBeenCalled();
  });
});
