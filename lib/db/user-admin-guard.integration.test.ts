import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  changeUserRoleWithAdminGuard,
  countAdminsExcluding,
  deleteUserWithAdminGuard,
  toggleUserDisabledWithAdminGuard,
} from "@/lib/db/users";
import { prisma } from "@/lib/prisma";

const PREFIX = `Admin Guard ${randomUUID()}`;
const EMAIL_PREFIX = `admin-guard-${randomUUID()}`;
const ADMIN_PERMISSION = `test:last-admin-${randomUUID()}`;

async function cleanup() {
  await prisma.user.deleteMany({
    where: { email: { startsWith: EMAIL_PREFIX } },
  });
  await prisma.role.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeEach(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

async function createRoles() {
  const adminRole = await prisma.role.create({
    data: {
      name: `${PREFIX} Admin`,
      permissions: [ADMIN_PERMISSION],
    },
  });
  const viewerRole = await prisma.role.create({
    data: {
      name: `${PREFIX} Viewer`,
      permissions: [],
    },
  });
  return { adminRole, viewerRole };
}

async function createMember(
  emailSuffix: string,
  roleId: string,
  disabled = false,
) {
  return prisma.user.create({
    data: {
      name: `${PREFIX} ${emailSuffix}`,
      email: `${EMAIL_PREFIX}-${emailSuffix}@example.test`,
      passwordHash: "not-used-in-this-test",
      roleId,
      disabled,
    },
  });
}

describe("last active admin guard", () => {
  it("does not count disabled admins as remaining admins", async () => {
    const { adminRole } = await createRoles();
    const activeAdmin = await createMember("active", adminRole.id);
    await createMember("disabled", adminRole.id, true);

    expect(await countAdminsExcluding(activeAdmin.id, ADMIN_PERMISSION)).toBe(
      0,
    );
  });

  it("blocks disabling, deleting, or demoting the last active admin", async () => {
    const { adminRole, viewerRole } = await createRoles();
    const activeAdmin = await createMember("active", adminRole.id);
    await createMember("disabled", adminRole.id, true);
    const actorPermissions = [ADMIN_PERMISSION];

    expect(
      await toggleUserDisabledWithAdminGuard({
        userId: activeAdmin.id,
        disabled: true,
        actorPermissions,
        adminPermission: ADMIN_PERMISSION,
      }),
    ).toBe("lastAdmin");
    expect(
      await deleteUserWithAdminGuard({
        userId: activeAdmin.id,
        actorPermissions,
        adminPermission: ADMIN_PERMISSION,
      }),
    ).toBe("lastAdmin");
    expect(
      await changeUserRoleWithAdminGuard({
        userId: activeAdmin.id,
        roleId: viewerRole.id,
        actorPermissions,
        adminPermission: ADMIN_PERMISSION,
      }),
    ).toBe("lastAdmin");

    const unchanged = await prisma.user.findUnique({
      where: { id: activeAdmin.id },
      select: { disabled: true, roleId: true },
    });
    expect(unchanged).toEqual({
      disabled: false,
      roleId: adminRole.id,
    });
  });

  it("serializes concurrent deletions so one active admin remains", async () => {
    const { adminRole } = await createRoles();
    const firstAdmin = await createMember("first", adminRole.id);
    const secondAdmin = await createMember("second", adminRole.id);
    const actorPermissions = [ADMIN_PERMISSION];

    const outcomes = await Promise.all([
      deleteUserWithAdminGuard({
        userId: firstAdmin.id,
        actorPermissions,
        adminPermission: ADMIN_PERMISSION,
      }),
      deleteUserWithAdminGuard({
        userId: secondAdmin.id,
        actorPermissions,
        adminPermission: ADMIN_PERMISSION,
      }),
    ]);

    expect(outcomes.filter((outcome) => outcome === "updated")).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome === "lastAdmin")).toHaveLength(
      1,
    );
    expect(
      await prisma.user.count({
        where: {
          email: { startsWith: EMAIL_PREFIX },
          disabled: false,
          role: { permissions: { has: ADMIN_PERMISSION } },
        },
      }),
    ).toBe(1);
  });

  it("rejects mutations outside the actor's permissions", async () => {
    const { adminRole } = await createRoles();
    const admin = await createMember("target", adminRole.id);

    expect(
      await toggleUserDisabledWithAdminGuard({
        userId: admin.id,
        disabled: true,
        actorPermissions: [],
        adminPermission: ADMIN_PERMISSION,
      }),
    ).toBe("forbidden");
    expect(
      await deleteUserWithAdminGuard({
        userId: admin.id,
        actorPermissions: [],
        adminPermission: ADMIN_PERMISSION,
      }),
    ).toBe("forbidden");
  });
});
