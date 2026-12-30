"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, arePermissionsSubset } from "@/lib/permissions";
import {
  createRole,
  deleteRole,
  duplicateRole,
  getRole,
  updateRole,
} from "@/lib/db/roles";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import {
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { getField } from "@/lib/utils";
import { roleSchema } from "@/lib/schemas/role";
import { createRoleErrorRedirect } from "@/lib/role-error-redirect";
import { isPrismaUniqueConstraintError } from "@/lib/prisma-errors";

export type RoleActionState =
  { ok: boolean; message: string; field?: string } | undefined;

function parseRoleForm(formData: FormData, overrideName?: string) {
  return roleSchema.safeParse({
    name: overrideName ?? getField(formData, "name"),
    description: getField(formData, "description"),
    permissions: formData.getAll("permissions").map(String),
  });
}

function isUniqueConstraintError(error: unknown): boolean {
  return isPrismaUniqueConstraintError(error);
}

function roleErrorKey(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  switch (error.message) {
    case "Role not found.":
      return "errors.notFound";
    case "The Admin role permissions cannot be changed.":
      return "errors.adminLocked";
    case "System roles cannot be deleted.":
      return "errors.systemCannotDelete";
    case "This role is assigned to one or more users. Reassign them before deleting.":
      return "errors.assignedUsers";
    default:
      return null;
  }
}

function roleFailureReason(
  error: unknown,
  translate: (key: string) => string,
): string {
  return translate(roleErrorKey(error) ?? "errors.genericFailure");
}

export async function createRoleAction(
  previousState: RoleActionState,
  formData: FormData,
): Promise<RoleActionState> {
  const actor = await requirePermission(PERMISSIONS.ROLES_MANAGE);
  const translations = await getTranslations("Admin.roles");

  const parsed = parseRoleForm(formData);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    let messageKey = "errors.invalidInput";
    if (issue?.path[0] === "name") {
      messageKey =
        issue.code === "too_big" ? "errors.nameTooLong" : "errors.nameRequired";
    } else if (issue?.path[0] === "description") {
      messageKey = "errors.descriptionTooLong";
    }
    return {
      ok: false,
      message: translations(messageKey),
      field: typeof issue?.path[0] === "string" ? issue.path[0] : undefined,
    };
  }
  if (!arePermissionsSubset(parsed.data.permissions, actor.permissions)) {
    return { ok: false, message: translations("errors.invalidInput") };
  }

  let role: Awaited<ReturnType<typeof createRole>>;
  try {
    role = await createRole(parsed.data);
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      return {
        ok: false,
        message: translations("errors.roleExists"),
        field: "name",
      };
    }
    return { ok: false, message: translations("errors.createFailed") };
  }

  await logAuditBestEffort(
    actor.id,
    AUDIT_ACTIONS.CREATE_ROLE,
    "Role",
    role.id,
  );

  // No revalidatePath here: this result is consumed by useActionState in a modal.
  // Revalidating the current route re-renders the modal and drops the returned
  // state in production builds. The client refreshes after closing instead.
  return { ok: true, message: translations("success") };
}

export async function updateRoleAction(
  previousState: RoleActionState,
  formData: FormData,
): Promise<RoleActionState> {
  const actor = await requirePermission(PERMISSIONS.ROLES_MANAGE);
  const translations = await getTranslations("Admin.roles");

  const roleId = getField(formData, "roleId");
  if (!roleId) {
    return { ok: false, message: translations("errors.missingRole") };
  }

  const existing = await getRole(roleId);
  if (!existing) {
    return { ok: false, message: translations("errors.notFound") };
  }

  const parsed = parseRoleForm(
    formData,
    existing.isSystem ? existing.name : undefined,
  );
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    let messageKey = "errors.invalidInput";
    if (issue?.path[0] === "name") {
      messageKey =
        issue.code === "too_big" ? "errors.nameTooLong" : "errors.nameRequired";
    } else if (issue?.path[0] === "description") {
      messageKey = "errors.descriptionTooLong";
    }
    return {
      ok: false,
      message: translations(messageKey),
      field: typeof issue?.path[0] === "string" ? issue.path[0] : undefined,
    };
  }

  if (
    roleId === actor.roleId ||
    !arePermissionsSubset(existing.permissions, actor.permissions) ||
    !arePermissionsSubset(parsed.data.permissions, actor.permissions)
  ) {
    return { ok: false, message: translations("errors.invalidInput") };
  }

  const beforeValues = existing as unknown as Record<string, unknown>;
  const afterValues = parsed.data as unknown as Record<string, unknown>;
  const changes = changedAuditFields(beforeValues, afterValues, [
    "name",
    "description",
    "permissions",
  ]);
  const addedPermissions = parsed.data.permissions.filter(
    (permission) => !existing.permissions.includes(permission),
  );
  const removedPermissions = existing.permissions.filter(
    (permission) => !parsed.data.permissions.includes(permission),
  );
  const meta = auditChangesMeta(
    changes,
    auditChangeValues(beforeValues, afterValues, changes),
  );
  const auditMeta = meta
    ? {
        ...meta,
        ...(addedPermissions.length > 0 ? { addedPermissions } : {}),
        ...(removedPermissions.length > 0 ? { removedPermissions } : {}),
      }
    : undefined;

  try {
    await updateRole(roleId, parsed.data);
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      return {
        ok: false,
        message: translations("errors.roleExists"),
        field: "name",
      };
    }
    const messageKey = roleErrorKey(error);
    return {
      ok: false,
      message: messageKey
        ? translations(messageKey)
        : translations("errors.updateFailed"),
    };
  }

  if (auditMeta) {
    await logAuditBestEffort(
      actor.id,
      AUDIT_ACTIONS.UPDATE_ROLE,
      "Role",
      roleId,
      auditMeta,
    );
  }

  // See createRoleAction: the client refreshes after closing the modal.
  return { ok: true, message: translations("updated") };
}

export async function duplicateRoleAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.ROLES_MANAGE);
  const translations = await getTranslations("Admin.roles");

  const roleId = getField(formData, "roleId");
  if (!roleId) {
    return;
  }

  const sourceRole = await getRole(roleId);
  if (!sourceRole) {
    redirect(createRoleErrorRedirect(translations("errors.notFound")));
  }
  if (!arePermissionsSubset(sourceRole.permissions, actor.permissions)) {
    redirect(createRoleErrorRedirect(translations("errors.invalidInput")));
  }

  let duplicatedRole: Awaited<ReturnType<typeof duplicateRole>>;
  try {
    duplicatedRole = await duplicateRole(roleId);
  } catch (error: unknown) {
    console.error(
      `[roles] failed to duplicate role ${roleId}:`,
      error instanceof Error ? error.message : String(error),
    );
    // Surface the failure - without this the admin sees a dead button.
    const reason = roleFailureReason(error, translations);
    redirect(
      createRoleErrorRedirect(
        translations("errors.duplicateFailed", { reason }),
      ),
    );
  }
  await logAuditBestEffort(
    actor.id,
    AUDIT_ACTIONS.DUPLICATE_ROLE,
    "Role",
    duplicatedRole.id,
    {
      sourceRoleId: roleId,
    },
  );
  revalidatePath("/admin/roles");
}

export async function deleteRoleAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.ROLES_MANAGE);
  const translations = await getTranslations("Admin.roles");

  const roleId = getField(formData, "roleId");
  if (!roleId) {
    return;
  }

  const role = await getRole(roleId);
  if (!role) {
    redirect(createRoleErrorRedirect(translations("errors.notFound")));
  }
  if (
    roleId === actor.roleId ||
    !arePermissionsSubset(role.permissions, actor.permissions)
  ) {
    redirect(createRoleErrorRedirect(translations("errors.invalidInput")));
  }

  try {
    await deleteRole(roleId);
  } catch (error: unknown) {
    console.error(
      `[roles] failed to delete role ${roleId}:`,
      error instanceof Error ? error.message : String(error),
    );
    const reason = roleFailureReason(error, translations);
    redirect(
      createRoleErrorRedirect(translations("errors.deleteFailed", { reason })),
    );
  }
  await logAuditBestEffort(
    actor.id,
    AUDIT_ACTIONS.DELETE_ROLE,
    "Role",
    roleId,
    undefined,
    role.name,
  );
  revalidatePath("/admin/roles");
}
