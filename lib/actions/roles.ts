"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Prisma } from "../../prisma/generated/prisma/client";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, arePermissionsSubset } from "@/lib/permissions";
import {
  createRole,
  deleteRole,
  duplicateRole,
  getRole,
  updateRole,
} from "@/lib/db/roles";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import {
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { getField } from "@/lib/utils";
import { roleSchema } from "@/lib/schemas/role";

export type RoleActionState =
  { ok: boolean; message: string; field?: string } | undefined;

function parseRoleForm(formData: FormData, overrideName?: string) {
  return roleSchema.safeParse({
    name: overrideName ?? getField(formData, "name"),
    description: getField(formData, "description"),
    permissions: formData.getAll("permissions").map(String),
  });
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

  try {
    const role = await createRole(parsed.data);
    await logAudit(actor.id, AUDIT_ACTIONS.CREATE_ROLE, "Role", role.id);
  } catch (error: unknown) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        message: translations("errors.roleExists"),
        field: "name",
      };
    }
    return { ok: false, message: translations("errors.createFailed") };
  }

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

  try {
    await updateRole(roleId, parsed.data);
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
    if (meta) {
      await logAudit(actor.id, AUDIT_ACTIONS.UPDATE_ROLE, "Role", roleId, {
        ...meta,
        ...(addedPermissions.length > 0 ? { addedPermissions } : {}),
        ...(removedPermissions.length > 0 ? { removedPermissions } : {}),
      });
    }
  } catch (error: unknown) {
    const messageKey = roleErrorKey(error);
    return {
      ok: false,
      message: messageKey
        ? translations(messageKey)
        : translations("errors.updateFailed"),
    };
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
    redirect(
      `/admin/roles?roleError=${encodeURIComponent(
        translations("errors.notFound"),
      )}`,
    );
  }
  if (!arePermissionsSubset(sourceRole.permissions, actor.permissions)) {
    redirect(
      `/admin/roles?roleError=${encodeURIComponent(
        translations("errors.invalidInput"),
      )}`,
    );
  }

  try {
    const role = await duplicateRole(roleId);
    await logAudit(actor.id, AUDIT_ACTIONS.DUPLICATE_ROLE, "Role", role.id, {
      sourceRoleId: roleId,
    });
    revalidatePath("/admin/roles");
  } catch (error: unknown) {
    console.error(
      `[roles] failed to duplicate role ${roleId}:`,
      error instanceof Error ? error.message : String(error),
    );
    // Surface the failure - without this the admin sees a dead button.
    const messageKey = roleErrorKey(error);
    let reason: string;
    if (messageKey) {
      reason = translations(messageKey);
    } else if (error instanceof Error) {
      reason = error.message;
    } else {
      reason = translations("errors.invalidInput");
    }
    redirect(
      `/admin/roles?roleError=${encodeURIComponent(
        translations("errors.duplicateFailed", { reason }),
      )}`,
    );
  }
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
    redirect(
      `/admin/roles?roleError=${encodeURIComponent(
        translations("errors.notFound"),
      )}`,
    );
  }
  if (
    roleId === actor.roleId ||
    !arePermissionsSubset(role.permissions, actor.permissions)
  ) {
    redirect(
      `/admin/roles?roleError=${encodeURIComponent(
        translations("errors.invalidInput"),
      )}`,
    );
  }

  try {
    await deleteRole(roleId);
    await logAudit(
      actor.id,
      AUDIT_ACTIONS.DELETE_ROLE,
      "Role",
      roleId,
      undefined,
      role.name,
    );
    revalidatePath("/admin/roles");
  } catch (error: unknown) {
    console.error(
      `[roles] failed to delete role ${roleId}:`,
      error instanceof Error ? error.message : String(error),
    );
    const messageKey = roleErrorKey(error);
    let reason: string;
    if (messageKey) {
      reason = translations(messageKey);
    } else if (error instanceof Error) {
      reason = error.message;
    } else {
      reason = translations("errors.invalidInput");
    }
    redirect(
      `/admin/roles?roleError=${encodeURIComponent(
        translations("errors.deleteFailed", { reason }),
      )}`,
    );
  }
}
