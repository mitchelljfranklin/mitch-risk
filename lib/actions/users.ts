"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, arePermissionsSubset } from "@/lib/permissions";
import {
  changeUserRoleWithAdminGuard,
  createUser,
  deleteUserWithAdminGuard,
  getUserDeletionImpact,
  getUserRoleSummary,
  hasLocalPassword,
  resetUserPassword,
  toggleUserDisabledWithAdminGuard,
  type UserAdminMutationOutcome,
} from "@/lib/db/users";
import { getRole } from "@/lib/db/roles";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import { getField } from "@/lib/utils";
import { isPasswordWithinMaxBytes, userCreateSchema } from "@/lib/schemas/auth";
import { prisma } from "@/lib/prisma";
import { createUserErrorRedirect } from "@/lib/user-error-redirect";
import { Prisma } from "../../prisma/generated/prisma/client";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export type UserActionState =
  { ok: boolean; message: string; field?: string } | undefined;

function userOutcomeErrorKey(
  outcome: Exclude<UserAdminMutationOutcome, "updated">,
): string {
  switch (outcome) {
    case "notFound":
      return "errors.userNotFound";
    case "forbidden":
      return "errors.forbidden";
    case "lastAdmin":
      return "errors.lastAdmin";
  }
}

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
      messageKey =
        issue.message === "passwordTooLong"
          ? "errors.invalidInput"
          : "errors.passwordTooShort";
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

export async function toggleUserAction(formData: FormData) {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const translations = await getTranslations("Admin.users");
  const userId = getField(formData, "userId");
  if (!userId || userId === actor.id) {
    redirect(createUserErrorRedirect(translations("errors.forbidden")));
  }
  const disabled = getField(formData, "disabled") === "true";
  const outcome = await toggleUserDisabledWithAdminGuard({
    userId,
    disabled,
    actorPermissions: actor.permissions,
    adminPermission: PERMISSIONS.SETTINGS_MANAGE,
  });
  if (outcome !== "updated") {
    redirect(
      createUserErrorRedirect(translations(userOutcomeErrorKey(outcome))),
    );
  }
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
  const translations = await getTranslations("Admin.users");
  const userId = getField(formData, "userId");
  const roleId = getField(formData, "roleId");

  if (!userId || userId === actor.id) {
    redirect(createUserErrorRedirect(translations("errors.forbidden")));
  }

  const role = await getRole(roleId);
  if (!role || !arePermissionsSubset(role.permissions, actor.permissions)) {
    redirect(createUserErrorRedirect(translations("errors.forbidden")));
  }

  const target = await getUserRoleSummary(userId);
  if (!target) {
    redirect(createUserErrorRedirect(translations("errors.userNotFound")));
  }
  if (!arePermissionsSubset(target.role.permissions, actor.permissions)) {
    redirect(createUserErrorRedirect(translations("errors.forbidden")));
  }

  const outcome = await changeUserRoleWithAdminGuard({
    userId,
    roleId,
    actorPermissions: actor.permissions,
    adminPermission: PERMISSIONS.SETTINGS_MANAGE,
  });
  if (outcome !== "updated") {
    redirect(
      createUserErrorRedirect(translations(userOutcomeErrorKey(outcome))),
    );
  }

  await logAudit(actor.id, AUDIT_ACTIONS.CHANGE_ROLE, "User", userId, {
    newRoleId: roleId,
    newRole: role.name,
  });
  revalidatePath("/admin/users");
}

export async function deleteUserAction(formData: FormData) {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const translations = await getTranslations("Admin.users");
  const userId = getField(formData, "userId");
  if (!userId || actor.id === userId) {
    redirect(createUserErrorRedirect(translations("errors.forbidden")));
  }

  const outcome = await deleteUserWithAdminGuard({
    userId,
    actorPermissions: actor.permissions,
    adminPermission: PERMISSIONS.SETTINGS_MANAGE,
    audit: { actorId: actor.id },
  });
  if (outcome !== "updated") {
    redirect(
      createUserErrorRedirect(translations(userOutcomeErrorKey(outcome))),
    );
  }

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
  const translations = await getTranslations("Admin.users");
  const userId = getField(formData, "userId");
  const password = getField(formData, "password");
  if (
    !userId ||
    userId === actor.id ||
    !password ||
    password.length < 12 ||
    !isPasswordWithinMaxBytes(password)
  ) {
    redirect(
      createUserErrorRedirect(
        translations(
          !password ||
            password.length < 12 ||
            !isPasswordWithinMaxBytes(password)
            ? "errors.invalidInput"
            : "errors.forbidden",
        ),
      ),
    );
  }
  const target = await getUserRoleSummary(userId);
  if (!target) {
    redirect(createUserErrorRedirect(translations("errors.userNotFound")));
  }
  if (
    !arePermissionsSubset(target.role.permissions, actor.permissions) ||
    !hasLocalPassword(target.passwordHash)
  ) {
    redirect(createUserErrorRedirect(translations("errors.forbidden")));
  }
  await resetUserPassword(userId, password);
  await logAudit(actor.id, AUDIT_ACTIONS.RESET_PASSWORD, "User", userId);
  revalidatePath("/admin/users");
}
