import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  actor: {
    id: "actor-1",
    roleId: "actor-role",
    permissions: ["roles:manage", "vendors:view"],
  },
  getRole: vi.fn(),
  createRole: vi.fn(),
  updateRole: vi.fn(),
  duplicateRole: vi.fn(),
  deleteRole: vi.fn(),
  logAudit: vi.fn(),
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => mocks.actor),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string, values?: unknown) => {
    if (
      values &&
      typeof values === "object" &&
      "reason" in values &&
      typeof (values as { reason?: unknown }).reason === "string"
    ) {
      return `${key}:${(values as { reason: string }).reason}`;
    }
    return key;
  }),
}));

vi.mock("@/lib/db/roles", () => ({
  createRole: mocks.createRole,
  deleteRole: mocks.deleteRole,
  duplicateRole: mocks.duplicateRole,
  getRole: mocks.getRole,
  updateRole: mocks.updateRole,
}));

vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    CREATE_ROLE: "CREATE_ROLE",
    UPDATE_ROLE: "UPDATE_ROLE",
    DUPLICATE_ROLE: "DUPLICATE_ROLE",
    DELETE_ROLE: "DELETE_ROLE",
  },
}));

import { Prisma } from "../../prisma/generated/prisma/client";
import {
  createRoleAction,
  deleteRoleAction,
  duplicateRoleAction,
  updateRoleAction,
} from "@/lib/actions/roles";

function roleFormData(): FormData {
  const formData = new FormData();
  formData.set("roleId", "role-1");
  return formData;
}

beforeEach(() => {
  mocks.getRole.mockReset();
  mocks.createRole.mockReset();
  mocks.updateRole.mockReset();
  mocks.duplicateRole.mockReset();
  mocks.deleteRole.mockReset();
  mocks.logAudit.mockReset();
  mocks.redirect.mockClear();
  mocks.getRole.mockResolvedValue({
    id: "role-1",
    name: "Custom role",
    description: "",
    permissions: ["vendors:view"],
    isSystem: false,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("role action error redirects", () => {
  it("does not expose raw internal errors when duplicating or deleting a role", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.duplicateRole.mockRejectedValue(
      new Error("internal database constraint detail"),
    );

    await expect(duplicateRoleAction(roleFormData())).rejects.toThrow(
      /^REDIRECT:/,
    );
    const duplicateUrl = String(mocks.redirect.mock.calls[0]?.[0] ?? "");
    expect(duplicateUrl).toContain("errors.duplicateFailed");
    expect(duplicateUrl).toContain("errors.genericFailure");
    expect(duplicateUrl).not.toContain("internal database constraint detail");

    mocks.redirect.mockClear();
    mocks.deleteRole.mockRejectedValue(
      new Error("internal database constraint detail"),
    );
    await expect(deleteRoleAction(roleFormData())).rejects.toThrow(
      /^REDIRECT:/,
    );
    const deleteUrl = String(mocks.redirect.mock.calls[0]?.[0] ?? "");
    expect(deleteUrl).toContain("errors.deleteFailed");
    expect(deleteUrl).toContain("errors.genericFailure");
    expect(deleteUrl).not.toContain("internal database constraint detail");
    expect(consoleError).toHaveBeenCalled();
  });

  it("maps a duplicate role name on update to roleExists without auditing", async () => {
    mocks.updateRole.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      }),
    );
    const formData = roleFormData();
    formData.set("name", "Existing role");
    formData.set("description", "");
    formData.append("permissions", "vendors:view");

    const result = await updateRoleAction(undefined, formData);

    expect(result).toEqual({
      ok: false,
      message: "errors.roleExists",
      field: "name",
    });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("keeps role mutations successful when post-commit audit logging fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.createRole.mockResolvedValueOnce({
      id: "role-new",
      name: "New role",
      description: "",
      permissions: [],
    });
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const createForm = new FormData();
    createForm.set("name", "New role");
    createForm.set("description", "");

    try {
      const created = await createRoleAction(undefined, createForm);
      expect(created).toEqual({ ok: true, message: "success" });
      expect(mocks.logAudit).toHaveBeenCalledWith(
        "actor-1",
        "CREATE_ROLE",
        "Role",
        "role-new",
      );
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("still maps known role errors to their translated reasons", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.duplicateRole.mockRejectedValue(new Error("Role not found."));

    await expect(duplicateRoleAction(roleFormData())).rejects.toThrow(
      /^REDIRECT:/,
    );
    const duplicateUrl = String(mocks.redirect.mock.calls[0]?.[0] ?? "");
    expect(duplicateUrl).toContain("errors.notFound");
    expect(duplicateUrl).not.toContain("errors.genericFailure");

    mocks.redirect.mockClear();
    mocks.deleteRole.mockRejectedValue(
      new Error(
        "This role is assigned to one or more users. Reassign them before deleting.",
      ),
    );
    await expect(deleteRoleAction(roleFormData())).rejects.toThrow(
      /^REDIRECT:/,
    );
    const deleteUrl = String(mocks.redirect.mock.calls[0]?.[0] ?? "");
    expect(deleteUrl).toContain("errors.assignedUsers");
  });
});
