import { type Role } from "../../prisma/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import {
  ALL_PERMISSIONS,
  SYSTEM_ROLE_DEFINITIONS,
  SYSTEM_ROLE_NAMES,
  findNewPermissionKeys,
  isValidPermission,
  systemRolePermissionAdditions,
} from "@/lib/permissions";

export type RoleWithUserCount = Role & { _count: { users: number } };

export function listRoles() {
  return prisma.role.findMany({
    orderBy: [{ isSystem: "desc" }, { name: "asc" }, { id: "asc" }],
    include: { _count: { select: { users: true } } },
  });
}

export function getRole(id: string) {
  return prisma.role.findUnique({ where: { id } });
}

export function getRoleByName(name: string) {
  return prisma.role.findUnique({ where: { name } });
}

export function countUsersInRole(roleId: string): Promise<number> {
  return prisma.user.count({ where: { roleId } });
}

function sanitizePermissions(permissions: string[]): string[] {
  return [...new Set(permissions.filter(isValidPermission))];
}

export async function createRole(input: {
  name: string;
  description?: string;
  permissions: string[];
}): Promise<Role> {
  return prisma.role.create({
    data: {
      name: input.name.trim(),
      description: input.description?.trim() || null,
      permissions: sanitizePermissions(input.permissions),
      isSystem: false,
    },
  });
}

export async function updateRole(
  id: string,
  input: { name: string; description?: string; permissions: string[] },
): Promise<Role> {
  const role = await prisma.role.findUnique({ where: { id } });
  if (!role) {
    throw new Error("Role not found.");
  }

  if (role.isSystem && role.name === SYSTEM_ROLE_NAMES.ADMIN) {
    throw new Error("The Admin role permissions cannot be changed.");
  }

  return prisma.role.update({
    where: { id },
    data: {
      name: role.isSystem ? role.name : input.name.trim(),
      description: input.description?.trim() || null,
      permissions: sanitizePermissions(input.permissions),
    },
  });
}

export async function deleteRole(id: string): Promise<void> {
  const role = await prisma.role.findUnique({
    where: { id },
    include: { _count: { select: { users: true } } },
  });
  if (!role) {
    throw new Error("Role not found.");
  }
  if (role.isSystem) {
    throw new Error("System roles cannot be deleted.");
  }
  if (role._count.users > 0) {
    throw new Error(
      "This role is assigned to one or more users. Reassign them before deleting.",
    );
  }

  await prisma.role.delete({ where: { id } });
}

export async function duplicateRole(id: string): Promise<Role> {
  const source = await prisma.role.findUnique({ where: { id } });
  if (!source) {
    throw new Error("Role not found.");
  }

  const baseName = `${source.name} (copy)`;
  let candidate = baseName;
  let attempt = 2;
  // Names are unique; find the first free "(copy)", "(copy 2)", ... variant.
  while (await prisma.role.findUnique({ where: { name: candidate } })) {
    candidate = `${source.name} (copy ${attempt})`;
    attempt += 1;
  }

  return prisma.role.create({
    data: {
      name: candidate,
      description: source.description,
      permissions: sanitizePermissions(source.permissions),
      isSystem: false,
    },
  });
}

function systemRoleFields(
  definition: (typeof SYSTEM_ROLE_DEFINITIONS)[number],
) {
  return {
    description: definition.description,
    permissions: [...definition.permissions],
    isSystem: true,
  };
}

export async function ensureSystemRoles(): Promise<void> {
  for (const definition of SYSTEM_ROLE_DEFINITIONS) {
    await prisma.role.upsert({
      where: { name: definition.name },
      update: systemRoleFields(definition),
      create: {
        name: definition.name,
        ...systemRoleFields(definition),
      },
    });
  }
}

// Upgrades ship new permission keys, and existing databases must gain them
// even when they were seeded before the key existed (this bit a real customer
// upgrading to v1.4.0: the Trust Center stayed invisible to admins). The Docker
// seed runs on every start, and additive-only convergence at boot also covers
// non-container deployments:
//
// - Admin is locked by design (updateRole refuses to edit it), so it is
//   always reset to the full current catalog.
// - The keys "new since this database's last seed" are those the stored
//   Admin permissions lack — everything already known to the database is
//   treated as a deliberate choice and left alone.
// - Reviewer/Viewer gain only those new keys that their shipped defaults
//   include. A key an admin deliberately removed from Reviewer is already
//   in the stored Admin set, so it never gets re-added.
// - Custom roles are never touched.
export async function convergeSystemRolePermissions(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1919246442, 1)::text`;
    const adminName = SYSTEM_ROLE_NAMES.ADMIN;
    const adminRole = await tx.role.findUnique({
      where: { name: adminName },
    });

    if (!adminRole) {
      // Fresh database — create all system roles from their definitions.
      for (const definition of SYSTEM_ROLE_DEFINITIONS) {
        await tx.role.upsert({
          where: { name: definition.name },
          update: systemRoleFields(definition),
          create: {
            name: definition.name,
            ...systemRoleFields(definition),
          },
        });
      }
      return;
    }

    const storedAdminPermissions = adminRole.permissions;
    const newKeys = findNewPermissionKeys(storedAdminPermissions);

    await tx.role.update({
      where: { id: adminRole.id },
      data: { permissions: [...ALL_PERMISSIONS] },
    });

    for (const definition of SYSTEM_ROLE_DEFINITIONS) {
      if (definition.name === adminName) continue;

      const role = await tx.role.findUnique({
        where: { name: definition.name },
      });
      if (!role) {
        await tx.role.create({
          data: {
            name: definition.name,
            ...systemRoleFields(definition),
          },
        });
        continue;
      }

      const permissionsToGain = systemRolePermissionAdditions(
        definition.permissions,
        newKeys,
      );
      if (permissionsToGain.length === 0) continue;

      await tx.role.update({
        where: { id: role.id },
        data: {
          permissions: [
            ...new Set([...role.permissions, ...permissionsToGain]),
          ],
        },
      });
    }
  });
}
