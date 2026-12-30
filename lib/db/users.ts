import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { Prisma, type User } from "../../prisma/generated/prisma/client";

import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { arePermissionsSubset } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { generateAccessToken } from "@/lib/tokens";

const PASSWORD_SALT_ROUNDS = 12;
const RESET_TOKEN_HOURS = 1;
const RESET_TOKEN_SEPARATOR = ".";
const DUMMY_PASSWORD_HASH =
  "$2b$12$iCgwRcvPFnboGlA1vldRYO0AxVLDhbc41CKmH3oXGjZBQJ/OhRpYK";

async function lockUserRow(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "users" WHERE id = ${userId} FOR UPDATE
  `;
  return rows.length > 0;
}

export async function lockUserEmail(
  tx: Prisma.TransactionClient,
  email: string,
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(1919246440, hashtext(${normalizedEmail}))::text`;
}

export function countUsers(): Promise<number> {
  return prisma.user.count();
}

export function countUsersWithPermission(permission: string): Promise<number> {
  return prisma.user.count({
    where: { disabled: false, role: { permissions: { has: permission } } },
  });
}

export function listUsers() {
  return prisma.user.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, email: true },
  });
}

export function listAssignableUsers() {
  return prisma.user.findMany({
    where: { disabled: false },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
}

export function getAssignableUser(id: string) {
  return prisma.user.findFirst({
    where: { id, disabled: false },
    select: { id: true },
  });
}

export function findAssignableUsersByEmails(emails: string[]) {
  if (emails.length === 0) return Promise.resolve([]);
  return prisma.user.findMany({
    where: {
      disabled: false,
      OR: emails.map((email) => ({
        email: { equals: email, mode: "insensitive" as const },
      })),
    },
    select: { id: true, email: true },
  });
}

export function listUsersFull() {
  return prisma.user.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      roleId: true,
      role: { select: { id: true, name: true } },
      disabled: true,
      createdAt: true,
    },
  });
}

export type StaffAccount = {
  id: string;
  name: string;
  email: string;
  roleId: string;
  roleName: string;
  rolePermissions: string[];
  disabled: boolean;
  createdAt: Date;
  lastActiveAt: Date;
  isSsoUser: boolean;
  hasLocalPassword: boolean;
};

export async function listStaffAccounts(): Promise<StaffAccount[]> {
  const users = await prisma.user.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      roleId: true,
      role: { select: { name: true, permissions: true } },
      disabled: true,
      createdAt: true,
      lastActiveAt: true,
      passwordHash: true,
      _count: { select: { ssoIdentities: true } },
    },
  });

  return users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    roleId: user.roleId,
    roleName: user.role.name,
    rolePermissions: user.role.permissions,
    disabled: user.disabled,
    createdAt: user.createdAt,
    lastActiveAt: user.lastActiveAt,
    isSsoUser: user._count.ssoIdentities > 0,
    hasLocalPassword: hasLocalPassword(user.passwordHash),
  }));
}

export async function toggleUserDisabled(id: string, disabled: boolean) {
  if (!disabled) {
    return prisma.user.update({ where: { id }, data: { disabled } });
  }

  return prisma.$transaction(async (tx) => {
    await lockUserRow(tx, id);
    await tx.passwordResetToken.updateMany({
      where: { userId: id, used: false },
      data: { used: true },
    });
    await tx.apiKey.updateMany({
      where: { createdBy: id, disabled: false },
      data: { disabled: true },
    });
    return tx.user.update({
      where: { id },
      data: { disabled, sessionVersion: { increment: 1 } },
    });
  });
}

export function changeUserRole(id: string, roleId: string) {
  return prisma.user.update({ where: { id }, data: { roleId } });
}

export function deleteUser(id: string) {
  return prisma.$transaction(async (tx) => {
    await tx.apiKey.updateMany({
      where: { createdBy: id, disabled: false },
      data: { disabled: true },
    });
    return tx.user.delete({ where: { id } });
  });
}

export type UserAdminMutationOutcome =
  "updated" | "notFound" | "forbidden" | "lastAdmin";

async function lockUserAdminMutations(
  tx: Prisma.TransactionClient,
): Promise<void> {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(1919246437, 1)::text`;
}

async function countOtherActiveAdmins(
  tx: Prisma.TransactionClient,
  userId: string,
  permission: string,
): Promise<number> {
  return tx.user.count({
    where: {
      id: { not: userId },
      disabled: false,
      role: { permissions: { has: permission } },
    },
  });
}

export async function toggleUserDisabledWithAdminGuard(params: {
  userId: string;
  disabled: boolean;
  actorPermissions: readonly string[];
  adminPermission: string;
}): Promise<UserAdminMutationOutcome> {
  return prisma.$transaction(async (tx) => {
    await lockUserAdminMutations(tx);
    await lockUserRow(tx, params.userId);
    const target = await tx.user.findUnique({
      where: { id: params.userId },
      select: {
        disabled: true,
        role: { select: { permissions: true } },
      },
    });
    if (!target) return "notFound";
    if (
      !arePermissionsSubset(target.role.permissions, params.actorPermissions)
    ) {
      return "forbidden";
    }
    if (
      params.disabled &&
      !target.disabled &&
      target.role.permissions.includes(params.adminPermission)
    ) {
      const others = await countOtherActiveAdmins(
        tx,
        params.userId,
        params.adminPermission,
      );
      if (others === 0) return "lastAdmin";
    }

    if (params.disabled) {
      await tx.passwordResetToken.updateMany({
        where: { userId: params.userId, used: false },
        data: { used: true },
      });
      await tx.apiKey.updateMany({
        where: { createdBy: params.userId, disabled: false },
        data: { disabled: true },
      });
      await tx.user.update({
        where: { id: params.userId },
        data: { disabled: true, sessionVersion: { increment: 1 } },
      });
    } else {
      await tx.user.update({
        where: { id: params.userId },
        data: { disabled: false },
      });
    }
    return "updated";
  });
}

export async function changeUserRoleWithAdminGuard(params: {
  userId: string;
  roleId: string;
  actorPermissions: readonly string[];
  adminPermission: string;
}): Promise<UserAdminMutationOutcome> {
  return prisma.$transaction(async (tx) => {
    await lockUserAdminMutations(tx);
    const [target, role] = await Promise.all([
      tx.user.findUnique({
        where: { id: params.userId },
        select: {
          disabled: true,
          role: { select: { permissions: true } },
        },
      }),
      tx.role.findUnique({
        where: { id: params.roleId },
        select: { permissions: true },
      }),
    ]);
    if (!target || !role) return "notFound";
    if (
      !arePermissionsSubset(target.role.permissions, params.actorPermissions) ||
      !arePermissionsSubset(role.permissions, params.actorPermissions)
    ) {
      return "forbidden";
    }

    const currentlyActiveAdmin =
      !target.disabled &&
      target.role.permissions.includes(params.adminPermission);
    const nextRoleIsAdmin = role.permissions.includes(params.adminPermission);
    if (currentlyActiveAdmin && !nextRoleIsAdmin) {
      const others = await countOtherActiveAdmins(
        tx,
        params.userId,
        params.adminPermission,
      );
      if (others === 0) return "lastAdmin";
    }

    await tx.user.update({
      where: { id: params.userId },
      data: { roleId: params.roleId },
    });
    return "updated";
  });
}

export async function deleteUserWithAdminGuard(params: {
  userId: string;
  actorPermissions: readonly string[];
  adminPermission: string;
  audit?: { actorId: string };
}): Promise<UserAdminMutationOutcome> {
  return prisma.$transaction(async (tx) => {
    await lockUserAdminMutations(tx);
    const target = await tx.user.findUnique({
      where: { id: params.userId },
      select: {
        name: true,
        email: true,
        disabled: true,
        role: { select: { permissions: true } },
      },
    });
    if (!target) return "notFound";
    if (
      !arePermissionsSubset(target.role.permissions, params.actorPermissions)
    ) {
      return "forbidden";
    }
    if (
      !target.disabled &&
      target.role.permissions.includes(params.adminPermission)
    ) {
      const others = await countOtherActiveAdmins(
        tx,
        params.userId,
        params.adminPermission,
      );
      if (others === 0) return "lastAdmin";
    }

    await tx.apiKey.updateMany({
      where: { createdBy: params.userId, disabled: false },
      data: { disabled: true },
    });
    await tx.user.delete({ where: { id: params.userId } });
    if (params.audit) {
      await tx.auditLog.create({
        data: {
          userId: params.audit.actorId,
          action: AUDIT_ACTIONS.DELETE_USER,
          entityType: "User",
          entityId: params.userId,
          entityName: target.name || target.email,
          meta: { email: target.email },
        },
      });
    }
    return "updated";
  });
}

export type DeletionImpact = {
  ownedVendors: number;
  reviewingAssessments: number;
  resolvedFindings: number;
  answerReviews: number;
  createdApiKeys: number;
};

export async function getUserDeletionImpact(
  userId: string,
): Promise<DeletionImpact> {
  const [
    ownedVendors,
    reviewingAssessments,
    resolvedFindings,
    answerReviews,
    createdApiKeys,
  ] = await Promise.all([
    prisma.vendor.count({ where: { ownerId: userId } }),
    prisma.assessment.count({ where: { reviewerId: userId } }),
    prisma.finding.count({ where: { resolvedById: userId } }),
    prisma.answerReview.count({ where: { reviewerId: userId } }),
    prisma.apiKey.count({ where: { createdBy: userId } }),
  ]);

  return {
    ownedVendors,
    reviewingAssessments,
    resolvedFindings,
    answerReviews,
    createdApiKeys,
  };
}

export function countAdminsExcluding(
  userId: string,
  permission: string,
): Promise<number> {
  return prisma.user.count({
    where: {
      id: { not: userId },
      disabled: false,
      role: { permissions: { has: permission } },
    },
  });
}

export function getUserRoleSummary(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      roleId: true,
      passwordHash: true,
      role: { select: { name: true, permissions: true } },
    },
  });
}

export async function resetUserPassword(
  id: string,
  password: string,
): Promise<void> {
  const passwordHash = await bcrypt.hash(password, PASSWORD_SALT_ROUNDS);
  await prisma.$transaction(async (tx) => {
    await lockUserRow(tx, id);
    await tx.passwordResetToken.updateMany({
      where: { userId: id, used: false },
      data: { used: true },
    });
    await tx.user.update({
      where: { id },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
  });
}

export async function resetUserPasswordWithAdminGuard(params: {
  userId: string;
  password: string;
  actorPermissions: readonly string[];
}): Promise<UserAdminMutationOutcome> {
  const passwordHash = await bcrypt.hash(params.password, PASSWORD_SALT_ROUNDS);
  return prisma.$transaction(async (tx) => {
    await lockUserAdminMutations(tx);
    await lockUserRow(tx, params.userId);
    const target = await tx.user.findUnique({
      where: { id: params.userId },
      select: {
        passwordHash: true,
        role: { select: { permissions: true } },
      },
    });
    if (!target) return "notFound";
    if (
      !arePermissionsSubset(target.role.permissions, params.actorPermissions)
    ) {
      return "forbidden";
    }
    if (!hasLocalPassword(target.passwordHash)) {
      return "forbidden";
    }
    await tx.passwordResetToken.updateMany({
      where: { userId: params.userId, used: false },
      data: { used: true },
    });
    await tx.user.update({
      where: { id: params.userId },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    return "updated";
  });
}

export async function updateUserProfileDetails(params: {
  userId: string;
  name?: string;
  email?: string;
  newPassword?: string;
}): Promise<boolean> {
  const updates: Prisma.UserUpdateInput = {};
  if (params.name !== undefined) updates.name = params.name;
  if (params.email !== undefined) updates.email = params.email;
  const newPassword =
    params.newPassword && params.newPassword.length > 0
      ? params.newPassword
      : undefined;

  if (!newPassword) {
    if (Object.keys(updates).length === 0) {
      return true;
    }
    return prisma.$transaction(async (tx) => {
      if (params.email !== undefined) {
        await lockUserEmail(tx, params.email);
      }
      if (!(await lockUserRow(tx, params.userId))) {
        return false;
      }
      await tx.user.update({
        where: { id: params.userId },
        data: updates,
      });
      return true;
    });
  }

  const passwordHash = await bcrypt.hash(newPassword, PASSWORD_SALT_ROUNDS);
  return prisma.$transaction(async (tx) => {
    if (params.email !== undefined) {
      await lockUserEmail(tx, params.email);
    }
    if (!(await lockUserRow(tx, params.userId))) {
      return false;
    }
    await tx.passwordResetToken.updateMany({
      where: { userId: params.userId, used: false },
      data: { used: true },
    });
    await tx.user.update({
      where: { id: params.userId },
      data: {
        ...updates,
        passwordHash,
        sessionVersion: { increment: 1 },
      },
    });
    return true;
  });
}

export function findUserByEmail(email: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { email: email.toLowerCase() } });
}

export async function getUserPasswordHash(
  id: string,
): Promise<string | undefined> {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { passwordHash: true },
  });
  if (!user) {
    return undefined;
  }
  return user.passwordHash ?? "";
}

export async function updateUserDisplayName(
  id: string,
  name: string,
): Promise<boolean> {
  const result = await prisma.user.updateMany({
    where: { id },
    data: { name },
  });
  return result.count > 0;
}

export function getUserSessionState(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: {
      disabled: true,
      roleId: true,
      sessionVersion: true,
      lastActiveAt: true,
      name: true,
      email: true,
    },
  });
}

export function markUserActive(id: string) {
  return prisma.user.update({
    where: { id },
    data: { lastActiveAt: new Date() },
  });
}

export async function rotateUserSessionVersion(id: string): Promise<number> {
  const user = await prisma.user.update({
    where: { id },
    data: { sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  });
  return user.sessionVersion;
}

export async function revokeUserSession(
  id: string,
  sessionVersion: number,
): Promise<boolean> {
  const result = await prisma.user.updateMany({
    where: { id, sessionVersion },
    data: { sessionVersion: { increment: 1 } },
  });
  return result.count > 0;
}

export function hasLocalPassword(passwordHash: string): boolean {
  return (passwordHash ?? "").trim().length > 0;
}

export async function getUserAuthInfo(
  userId: string,
): Promise<{ hasLocalPassword: boolean; isSsoUser: boolean } | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      passwordHash: true,
      _count: { select: { ssoIdentities: true } },
    },
  });
  if (!user) {
    return null;
  }
  return {
    hasLocalPassword: hasLocalPassword(user.passwordHash),
    isSsoUser: user._count.ssoIdentities > 0,
  };
}

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  roleId: string;
}): Promise<User> {
  const passwordHash = await bcrypt.hash(input.password, PASSWORD_SALT_ROUNDS);
  const email = input.email.trim().toLowerCase();

  return prisma.$transaction(async (tx) => {
    await lockUserEmail(tx, email);
    return tx.user.create({
      data: {
        name: input.name,
        email,
        passwordHash,
        roleId: input.roleId,
      },
    });
  });
}

export async function createFirstAdmin(input: {
  name: string;
  email: string;
  password: string;
  roleId: string;
}): Promise<User | null> {
  const passwordHash = await bcrypt.hash(input.password, PASSWORD_SALT_ROUNDS);

  try {
    return await prisma.$transaction(
      async (tx) => {
        if ((await tx.user.count()) > 0) {
          return null;
        }
        return tx.user.create({
          data: {
            name: input.name,
            email: input.email.toLowerCase(),
            passwordHash,
            roleId: input.roleId,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2002" || error.code === "P2034")
    ) {
      return null;
    }
    throw error;
  }
}

export async function verifyUserCredentials(
  email: string,
  password: string,
): Promise<User | null> {
  const user = await findUserByEmail(email);
  if (!user) {
    await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
    return null;
  }

  const hasPassword = hasLocalPassword(user.passwordHash);
  const isPasswordValid = await bcrypt.compare(
    password,
    hasPassword ? user.passwordHash : DUMMY_PASSWORD_HASH,
  );
  if (!isPasswordValid || !hasPassword) {
    return null;
  }

  return user;
}

function parseResetToken(
  rawToken: string,
): { id: string; secret: string } | null {
  const separatorIndex = rawToken.indexOf(RESET_TOKEN_SEPARATOR);
  if (separatorIndex <= 0 || separatorIndex === rawToken.length - 1) {
    return null;
  }
  return {
    id: rawToken.slice(0, separatorIndex),
    secret: rawToken.slice(separatorIndex + 1),
  };
}

export async function createPasswordResetToken(
  userId: string,
): Promise<string> {
  const id = randomBytes(16).toString("base64url");
  const secret = generateAccessToken();
  const expiresAt = new Date(Date.now() + RESET_TOKEN_HOURS * 60 * 60 * 1000);
  const tokenHash = await bcrypt.hash(secret, PASSWORD_SALT_ROUNDS);
  await prisma.$transaction(async (tx) => {
    await lockUserRow(tx, userId);
    await tx.passwordResetToken.updateMany({
      where: { userId, used: false },
      data: { used: true },
    });
    await tx.passwordResetToken.create({
      data: { id, userId, tokenHash, expiresAt },
    });
  });
  return `${id}${RESET_TOKEN_SEPARATOR}${secret}`;
}

export async function resetPasswordUsingToken(
  rawToken: string,
  newPassword: string,
): Promise<string | null> {
  const parsedToken = parseResetToken(rawToken);
  if (!parsedToken) return null;

  const record = await prisma.passwordResetToken.findUnique({
    where: { id: parsedToken.id },
  });
  if (!record || record.used || record.expiresAt < new Date()) return null;
  if (!(await bcrypt.compare(parsedToken.secret, record.tokenHash))) {
    return null;
  }

  const passwordHash = await bcrypt.hash(newPassword, PASSWORD_SALT_ROUNDS);
  return prisma.$transaction(async (tx) => {
    await lockUserRow(tx, record.userId);
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, used: false },
      data: { used: true },
    });
    if (claimed.count === 0) return null;
    await tx.passwordResetToken.updateMany({
      where: { userId: record.userId, used: false },
      data: { used: true },
    });
    await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    return record.userId;
  });
}

export async function consumeResetToken(
  rawToken: string,
): Promise<string | null> {
  const parsedToken = parseResetToken(rawToken);
  if (!parsedToken) return null;

  const record = await prisma.passwordResetToken.findUnique({
    where: { id: parsedToken.id },
  });
  if (!record) return null;
  if (record.used) return null;
  if (record.expiresAt < new Date()) return null;

  const secretMatches = await bcrypt.compare(
    parsedToken.secret,
    record.tokenHash,
  );
  if (!secretMatches) return null;

  return prisma.$transaction(async (tx) => {
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, used: false },
      data: { used: true },
    });
    if (claimed.count === 0) return null;
    return record.userId;
  });
}

export async function findValidResetToken(
  rawToken: string,
): Promise<User | null> {
  const parsedToken = parseResetToken(rawToken);
  if (!parsedToken) return null;

  const record = await prisma.passwordResetToken.findUnique({
    where: { id: parsedToken.id },
    include: { user: true },
  });
  if (!record || record.used || record.expiresAt < new Date()) {
    return null;
  }

  const secretMatches = await bcrypt.compare(
    parsedToken.secret,
    record.tokenHash,
  );
  if (!secretMatches) return null;

  return record.user;
}
