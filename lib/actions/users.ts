"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, arePermissionsSubset } from "@/lib/permissions";
import {
  changeUserRole,
  countAdminsExcluding,
  countUsersWithPermission,
  createUser,
  deleteUser,
  getUserDeletionImpact,
  getUserRoleSummary,
  resetUserPassword,
  toggleUserDisabled,
} from "@/lib/db/users";
import { getRole } from "@/lib/db/roles";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import { getField } from "@/lib/utils";
import { userCreateSchema } from "@/lib/schemas/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "../../prisma/generated/prisma/client";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export type UserActionState =
  { ok: boolean; message: string; field?: string } | undefined;

export async function addUserAction(
  previousState: UserActionState,
  formData: FormData,
): Promise<UserActionState> {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const translations = await getTranslations("Admin.users");

  const parsed = userCreateSchema.safeParse({
    name: getField(formData, "name"),
    email: getField(formData, "email"),
    password: getField(formData, "password"),
    roleId: getField(formData, "roleId"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    let messageKey = "errors.invalidInput";
    if (issue?.path[0] === "name") messageKey = "errors.nameRequired";
    else if (issue?.path[0] === "email") messageKey = "errors.emailInvalid";
    else if (issue?.path[0] === "password") {
      messageKey = "errors.passwordTooShort";
    } else if (issue?.path[0] === "roleId") {
      messageKey = "errors.roleRequired";
    }
    return {
      ok: false,
      message: translations(messageKey),
      field: typeof issue?.path[0] === "string" ? issue.path[0] : undefined,
    };
  }

  const role = await getRole(parsed.data.roleId);
  if (!role) {
    return {
      ok: false,
      message: translations("errors.roleNotFound"),
      field: "roleId",
    };
  }
  if (!arePermissionsSubset(role.permissions, actor.permissions)) {
    return { ok: false, message: translations("errors.invalidInput") };
  }

  let created: Awaited<ReturnType<typeof createUser>>;
  try {
    created = await createUser(parsed.data);
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      return {
        ok: false,
        message: translations("errors.emailExists"),
        field: "email",
      };
    }
    console.error(
      `[users] failed to create user ${parsed.data.email}:`,
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, message: translations("errors.createFailed") };
  }

  await logAudit(
    actor.id,
    AUDIT_ACTIONS.CREATE_USER,
    "User",
    created.id,
    undefined,
    created.name || created.email,
  );
  // Result is consumed by useActionState in a modal; the client refreshes after
  // closing (see useActionFeedback) rather than revalidating the current route.
  return { ok: true, message: translations("success") };
}

async function wouldRemoveLastAdmin(userId: string): Promise<boolean> {
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      disabled: true,
      role: { select: { permissions: true } },
    },
  });
  if (!target || target.disabled) {
    return false;
  }
  if (!target.role.permissions.includes(PERMISSIONS.SETTINGS_MANAGE)) {
    return false;
  }
  const admins = await countUsersWithPermission(PERMISSIONS.SETTINGS_MANAGE);
  return admins <= 1;
}

export async function toggleUserAction(formData: FormData) {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const userId = getField(formData, "userId");
  const disabled = getField(formData, "disabled") === "true";
  const target = await getUserRoleSummary(userId);
  if (
    !target ||
    !arePermissionsSubset(target.role.permissions, actor.permissions)
  ) {
    return;
  }
  if (disabled && (await wouldRemoveLastAdmin(userId))) {
    return;
  }
  await toggleUserDisabled(userId, disabled);
  await logAudit(
    actor.id,
    disabled ? AUDIT_ACTIONS.DISABLE_USER : AUDIT_ACTIONS.ENABLE_USER,
    "User",
    userId,
  );
  revalidatePath("/admin/users");
}

export async function changeRoleAction(formData: FormData) {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const userId = getField(formData, "userId");
  const roleId = getField(formData, "roleId");

  if (!userId || userId === actor.id) {
    return;
  }

  const role = await getRole(roleId);
  if (!role || !arePermissionsSubset(role.permissions, actor.permissions)) {
    return;
  }

  const target = await getUserRoleSummary(userId);
  if (
    !target ||
    !arePermissionsSubset(target.role.permissions, actor.permissions)
  ) {
    return;
  }

  if (
    !role.permissions.includes(PERMISSIONS.SETTINGS_MANAGE) &&
    (await wouldRemoveLastAdmin(userId))
  ) {
    return;
  }

  await changeUserRole(userId, roleId);
  await logAudit(actor.id, AUDIT_ACTIONS.CHANGE_ROLE, "User", userId, {
    newRoleId: roleId,
    newRole: role.name,
  });
  revalidatePath("/admin/users");
}

export async function deleteUserAction(formData: FormData) {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const userId = getField(formData, "userId");
  if (!userId || actor.id === userId) {
    return;
  }

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      name: true,
      email: true,
      role: { select: { permissions: true } },
    },
  });
  if (
    !target ||
    !arePermissionsSubset(target.role.permissions, actor.permissions)
  ) {
    return;
  }

  if (target.role.permissions.includes(PERMISSIONS.SETTINGS_MANAGE)) {
    const otherAdmins = await countAdminsExcluding(
      userId,
      PERMISSIONS.SETTINGS_MANAGE,
    );
    if (otherAdmins === 0) {
      return;
    }
  }

  await logAudit(
    actor.id,
    AUDIT_ACTIONS.DELETE_USER,
    "User",
    userId,
    { email: target.email },
    target.name || target.email,
  );
  await deleteUser(userId);
  revalidatePath("/admin/users");
}

export async function getUserDeletionImpactAction(formData: FormData) {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const userId = getField(formData, "userId");
  if (!userId) return null;
  const target = await getUserRoleSummary(userId);
  if (
    !target ||
    !arePermissionsSubset(target.role.permissions, actor.permissions)
  ) {
    return null;
  }
  return getUserDeletionImpact(userId);
}

export async function resetPasswordAction(formData: FormData) {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const userId = getField(formData, "userId");
  const password = getField(formData, "password");
  if (!password || password.length < 12) {
    return;
  }
  const target = await getUserRoleSummary(userId);
  if (
    !target ||
    !arePermissionsSubset(target.role.permissions, actor.permissions)
  ) {
    return;
  }
  await resetUserPassword(userId, password);
  await logAudit(actor.id, AUDIT_ACTIONS.RESET_PASSWORD, "User", userId);
  revalidatePath("/admin/users");
}
