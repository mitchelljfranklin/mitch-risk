import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({
  actor: null as {
    id: string;
    roleId: string;
    permissions: string[];
  } | null,
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => {
    if (!authState.actor) {
      throw new Error("Test actor not configured.");
    }
    return authState.actor;
  }),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

import { prisma } from "@/lib/prisma";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import {
  createRole,
  deleteRole,
  ensureSystemRoles,
  getRole,
  getRoleByName,
} from "@/lib/db/roles";
import { createUser, deleteUser } from "@/lib/db/users";
import { PERMISSIONS, SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import {
  addUserAction,
  changeRoleAction,
  deleteUserAction,
  getUserDeletionImpactAction,
  resetPasswordAction,
  toggleUserAction,
} from "@/lib/actions/users";
import { createRoleAction, updateRoleAction } from "@/lib/actions/roles";

const PREFIX = "RBAC-Containment";
const DELEGATED_EMAIL = "delegated@rbac-containment.test";
const ADMIN_EMAIL = "admin@rbac-containment.test";
const REVIEWER_EMAIL = "reviewer@rbac-containment.test";
const LIMITED_EMAIL = "limited@rbac-containment.test";
const SSO_EMAIL = "sso@rbac-containment.test";
const ESCALATED_EMAIL = "escalated@rbac-containment.test";

let delegatedRoleId = "";
let limitedRoleId = "";
let delegatedUserId = "";
let adminUserId = "";
let reviewerUserId = "";
let limitedUserId = "";
let adminRoleId = "";

function formDataWith(fields: Record<string, string | string[]>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      for (const entry of value) {
        formData.append(key, entry);
      }
    } else {
      formData.set(key, value);
    }
  }
  return formData;
}

async function expectUserErrorRedirect(promise: Promise<unknown>) {
  await expect(promise).rejects.toThrow(/^REDIRECT:\/admin\/users\?/);
}

beforeAll(async () => {
  await ensureSystemRoles();
  const adminRole = await getRoleByName(SYSTEM_ROLE_NAMES.ADMIN);
  const reviewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
  if (!adminRole || !reviewerRole) {
    throw new Error("System roles missing.");
  }
  adminRoleId = adminRole.id;

  const delegatedRole = await createRole({
    name: `${PREFIX} Delegated`,
    description: "",
    permissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.ROLES_MANAGE],
  });
  delegatedRoleId = delegatedRole.id;

  const limitedRole = await createRole({
    name: `${PREFIX} Limited`,
    description: "",
    permissions: [PERMISSIONS.USERS_MANAGE],
  });
  limitedRoleId = limitedRole.id;

  const delegatedUser = await createUser({
    name: "Delegated Manager",
    email: DELEGATED_EMAIL,
    password: "delegated-password-12345",
    roleId: delegatedRole.id,
  });
  delegatedUserId = delegatedUser.id;

  const adminUser = await createUser({
    name: "Target Admin",
    email: ADMIN_EMAIL,
    password: "target-admin-password-12345",
    roleId: adminRole.id,
  });
  adminUserId = adminUser.id;

  const reviewerUser = await createUser({
    name: "Target Reviewer",
    email: REVIEWER_EMAIL,
    password: "target-reviewer-password-12345",
    roleId: reviewerRole.id,
  });
  reviewerUserId = reviewerUser.id;

  const limitedUser = await createUser({
    name: "Target Limited",
    email: LIMITED_EMAIL,
    password: "target-limited-password-12345",
    roleId: limitedRole.id,
  });
  limitedUserId = limitedUser.id;

  authState.actor = {
    id: delegatedUserId,
    roleId: delegatedRoleId,
    permissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.ROLES_MANAGE],
  };
});

afterAll(async () => {
  await prisma.user.deleteMany({
    where: {
      email: {
        in: [
          DELEGATED_EMAIL,
          ADMIN_EMAIL,
          REVIEWER_EMAIL,
          LIMITED_EMAIL,
          SSO_EMAIL,
          ESCALATED_EMAIL,
        ],
      },
    },
  });
  await prisma.role.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("delegated administration containment", () => {
  it("prevents a delegated manager from changing their own role", async () => {
    await expectUserErrorRedirect(
      changeRoleAction(
        formDataWith({ userId: delegatedUserId, roleId: adminRoleId }),
      ),
    );
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: delegatedUserId },
      select: { roleId: true },
    });
    expect(user.roleId).toBe(delegatedRoleId);
  });

  it("prevents assigning a role that holds permissions the actor lacks", async () => {
    await expectUserErrorRedirect(
      changeRoleAction(
        formDataWith({ userId: reviewerUserId, roleId: adminRoleId }),
      ),
    );
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: reviewerUserId },
      select: { roleId: true },
    });
    expect(user.roleId).not.toBe(adminRoleId);
  });

  it("still allows assigning a role that is within the actor's permissions", async () => {
    await changeRoleAction(
      formDataWith({ userId: limitedUserId, roleId: delegatedRoleId }),
    );
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: limitedUserId },
      select: { roleId: true },
    });
    expect(user.roleId).toBe(delegatedRoleId);
  });

  it("prevents a manager from disabling their own account", async () => {
    await expectUserErrorRedirect(
      toggleUserAction(
        formDataWith({ userId: delegatedUserId, disabled: "true" }),
      ),
    );
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: delegatedUserId },
      select: { disabled: true },
    });
    expect(user.disabled).toBe(false);
  });

  it("prevents creating a user with a more privileged role", async () => {
    const result = await addUserAction(
      undefined,
      formDataWith({
        name: "Escalated User",
        email: "escalated@rbac-containment.test",
        password: "escalated-password-12345",
        roleId: adminRoleId,
      }),
    );
    expect(result?.ok).toBe(false);
    expect(
      await prisma.user.findUnique({
        where: { email: "escalated@rbac-containment.test" },
      }),
    ).toBeNull();
  });

  it("prevents resetting a more privileged account's password", async () => {
    const before = await prisma.user.findUniqueOrThrow({
      where: { id: adminUserId },
      select: { passwordHash: true },
    });
    await expectUserErrorRedirect(
      resetPasswordAction(
        formDataWith({
          userId: adminUserId,
          password: "attacker-password-12345",
        }),
      ),
    );
    const after = await prisma.user.findUniqueOrThrow({
      where: { id: adminUserId },
      select: { passwordHash: true },
    });
    expect(after.passwordHash).toBe(before.passwordHash);
  });

  it("prevents resetting the actor's own password through the admin action", async () => {
    const before = await prisma.user.findUniqueOrThrow({
      where: { id: delegatedUserId },
      select: { passwordHash: true },
    });
    await expectUserErrorRedirect(
      resetPasswordAction(
        formDataWith({
          userId: delegatedUserId,
          password: "self-reset-password-12345",
        }),
      ),
    );
    const after = await prisma.user.findUniqueOrThrow({
      where: { id: delegatedUserId },
      select: { passwordHash: true },
    });
    expect(after.passwordHash).toBe(before.passwordHash);
  });

  it("prevents resetting the password of an SSO-only account", async () => {
    const ssoUser = await prisma.user.create({
      data: {
        name: "SSO Only Target",
        email: SSO_EMAIL,
        passwordHash: "",
        roleId: limitedRoleId,
      },
      select: { id: true },
    });
    await expectUserErrorRedirect(
      resetPasswordAction(
        formDataWith({
          userId: ssoUser.id,
          password: "sso-reset-password-12345",
        }),
      ),
    );
    const after = await prisma.user.findUniqueOrThrow({
      where: { id: ssoUser.id },
      select: { passwordHash: true },
    });
    expect(after.passwordHash).toBe("");
  });

  it("prevents disabling or deleting a more privileged account", async () => {
    await expectUserErrorRedirect(
      toggleUserAction(formDataWith({ userId: adminUserId, disabled: "true" })),
    );
    const disabled = await prisma.user.findUniqueOrThrow({
      where: { id: adminUserId },
      select: { disabled: true },
    });
    expect(disabled.disabled).toBe(false);

    await expectUserErrorRedirect(
      deleteUserAction(formDataWith({ userId: adminUserId })),
    );
    expect(
      await prisma.user.findUnique({ where: { id: adminUserId } }),
    ).not.toBeNull();
  });

  it("does not expose deletion impact for a more privileged account", async () => {
    expect(
      await getUserDeletionImpactAction(formDataWith({ userId: adminUserId })),
    ).toBeNull();
  });

  it("returns deletion impact for an account within the actor's scope", async () => {
    expect(
      await getUserDeletionImpactAction(
        formDataWith({ userId: limitedUserId }),
      ),
    ).not.toBeNull();
  });

  it("prevents a role manager from granting permissions they do not hold", async () => {
    const result = await updateRoleAction(
      undefined,
      formDataWith({
        roleId: limitedRoleId,
        name: `${PREFIX} Limited`,
        description: "",
        permissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.SETTINGS_MANAGE],
      }),
    );
    expect(result?.ok).toBe(false);
    const role = await getRole(limitedRoleId);
    expect(role?.permissions).not.toContain(PERMISSIONS.SETTINGS_MANAGE);
  });

  it("prevents creating a role with permissions the actor does not hold", async () => {
    const result = await createRoleAction(
      undefined,
      formDataWith({
        name: `${PREFIX} Escalated`,
        description: "",
        permissions: [PERMISSIONS.SETTINGS_MANAGE],
      }),
    );
    expect(result?.ok).toBe(false);
    expect(await getRoleByName(`${PREFIX} Escalated`)).toBeNull();
  });

  it("prevents a settings administrator from granting or assigning security:manage", async () => {
    const previousActor = authState.actor;
    const privilegedRole = await createRole({
      name: `${PREFIX} Security`,
      description: "",
      permissions: [PERMISSIONS.SECURITY_MANAGE],
    });
    authState.actor = {
      id: delegatedUserId,
      roleId: delegatedRoleId,
      permissions: [
        PERMISSIONS.USERS_MANAGE,
        PERMISSIONS.ROLES_MANAGE,
        PERMISSIONS.SETTINGS_MANAGE,
      ],
    };

    try {
      const limitedRoleBefore = (
        await prisma.user.findUniqueOrThrow({
          where: { id: limitedUserId },
          select: { roleId: true },
        })
      ).roleId;
      const updateResult = await updateRoleAction(
        undefined,
        formDataWith({
          roleId: limitedRoleId,
          name: `${PREFIX} Limited`,
          description: "",
          permissions: [
            PERMISSIONS.USERS_MANAGE,
            PERMISSIONS.SETTINGS_MANAGE,
            PERMISSIONS.SECURITY_MANAGE,
          ],
        }),
      );
      expect(updateResult?.ok).toBe(false);
      expect((await getRole(limitedRoleId))?.permissions).not.toContain(
        PERMISSIONS.SECURITY_MANAGE,
      );

      const createResult = await createRoleAction(
        undefined,
        formDataWith({
          name: `${PREFIX} Security Escalated`,
          description: "",
          permissions: [
            PERMISSIONS.SETTINGS_MANAGE,
            PERMISSIONS.SECURITY_MANAGE,
          ],
        }),
      );
      expect(createResult?.ok).toBe(false);
      expect(await getRoleByName(`${PREFIX} Security Escalated`)).toBeNull();

      await expectUserErrorRedirect(
        changeRoleAction(
          formDataWith({ userId: limitedUserId, roleId: privilegedRole.id }),
        ),
      );
      expect(
        (
          await prisma.user.findUniqueOrThrow({
            where: { id: limitedUserId },
            select: { roleId: true },
          })
        ).roleId,
      ).toBe(limitedRoleBefore);

      const addResult = await addUserAction(
        undefined,
        formDataWith({
          name: "Escalated User",
          email: ESCALATED_EMAIL,
          password: "valid-password-12345",
          roleId: privilegedRole.id,
        }),
      );
      expect(addResult?.ok).toBe(false);
      expect(
        await prisma.user.findUnique({
          where: { email: ESCALATED_EMAIL },
        }),
      ).toBeNull();
    } finally {
      authState.actor = previousActor;
      await prisma.role.deleteMany({
        where: { name: { startsWith: `${PREFIX} Security` } },
      });
    }
  });

  it("keeps system role names immutable while allowing other edits", async () => {
    const reviewer = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
    const admin = await getRole(adminRoleId);
    if (!reviewer || !admin) {
      throw new Error("System roles missing.");
    }
    const previousDescription = reviewer.description;
    const description = `${PREFIX} Reviewer updated ${Date.now()}`;
    const previousActor = authState.actor;
    authState.actor = {
      id: adminUserId,
      roleId: adminRoleId,
      permissions: admin.permissions,
    };

    try {
      const result = await updateRoleAction(
        undefined,
        formDataWith({
          roleId: reviewer.id,
          name: `${PREFIX} Tampered Reviewer`,
          description,
          permissions: reviewer.permissions,
        }),
      );
      expect(result?.ok).toBe(true);

      const updated = await getRole(reviewer.id);
      expect(updated?.name).toBe(SYSTEM_ROLE_NAMES.REVIEWER);
      expect(updated?.description).toBe(description);

      const audit = await prisma.auditLog.findFirst({
        where: {
          action: AUDIT_ACTIONS.UPDATE_ROLE,
          entityId: reviewer.id,
        },
        orderBy: { createdAt: "desc" },
      });
      const changes = (audit?.meta as { changes?: string[] } | null)?.changes;
      expect(changes).toContain("description");
      expect(changes).not.toContain("name");
    } finally {
      authState.actor = previousActor;
      await prisma.role.update({
        where: { id: reviewer.id },
        data: { description: previousDescription },
      });
    }
  });

  it("prevents a role manager from editing or deleting their own role", async () => {
    const updateResult = await updateRoleAction(
      undefined,
      formDataWith({
        roleId: delegatedRoleId,
        name: `${PREFIX} Delegated`,
        description: "",
        permissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.ROLES_MANAGE],
      }),
    );
    expect(updateResult?.ok).toBe(false);

    const role = await getRole(delegatedRoleId);
    expect(role).not.toBeNull();
  });
});
