"use server";

import { revalidatePath } from "next/cache";
import { randomBytes } from "crypto";
import { getTranslations } from "next-intl/server";

import { requirePermission, getCurrentUser } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import {
  getActionForAudit,
  updateAction,
} from "@/lib/db/customer-responsibility";
import {
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { getAssignableUser } from "@/lib/db/users";
import { getField } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import {
  ALLOWED_ATTACHMENT_EXTS,
  MAX_ATTACHMENT_BYTES,
  validateMagicBytes,
} from "@/lib/upload-validation";

export async function updateResponsibilityAction(
  _previousState: { ok: boolean; message: string } | undefined,
  formData: FormData,
): Promise<{ ok: boolean; message: string } | undefined> {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);
  const translations = await getTranslations("Vendors.customerResponsibility");

  const actionId = getField(formData, "actionId");
  const vendorId = getField(formData, "vendorId");
  const status = getField(formData, "status");
  const rawAssignedToId = getField(formData, "assignedToId");
  const assignedToId =
    rawAssignedToId === "__unassigned__" ? "" : rawAssignedToId;
  const notes = getField(formData, "notes");

  if (!actionId || !vendorId) {
    return { ok: false, message: translations("errors.missingFields") };
  }

  const data: Record<string, unknown> = {};

  if (status) {
    if (
      !["PENDING", "IN_PROGRESS", "COMPLETED", "NOT_APPLICABLE"].includes(
        status,
      )
    ) {
      return { ok: false, message: translations("errors.invalidStatus") };
    }
    data.status = status;
    data.completedAt = status === "COMPLETED" ? new Date() : null;
  }

  if (formData.has("assignedToId")) {
    if (assignedToId) {
      const assignee = await getAssignableUser(assignedToId);
      if (!assignee) {
        return { ok: false, message: translations("errors.invalidAssignee") };
      }
    }
    data.assignedToId = assignedToId || null;
  }

  if (formData.has("notes")) {
    data.notes = notes || null;
  }

  const existing = await getActionForAudit(actionId);
  if (!existing) {
    return { ok: false, message: translations("errors.missingFields") };
  }

  const after: Record<string, unknown> = {};
  if ("status" in data) after.status = data.status;
  if ("assignedToId" in data) after.assignedToId = data.assignedToId;
  if ("notes" in data) after.notes = data.notes;
  const beforeValues = existing as unknown as Record<string, unknown>;
  const changes = changedAuditFields(beforeValues, after, Object.keys(after));
  const attachment = formData.get("attachmentFile");
  if (attachment instanceof File && attachment.size > 0) {
    changes.push("attachment");
  }

  if (changes.length === 0) {
    return { ok: false, message: translations("errors.noChanges") };
  }

  if (Object.keys(data).length > 0) {
    await updateAction(actionId, data);
  }

  const uploaded = await handleAttachmentUpload(
    formData,
    "CustomerResponsibilityAction",
    actionId,
  );
  if (!uploaded) {
    const attachmentIndex = changes.indexOf("attachment");
    if (attachmentIndex !== -1) {
      changes.splice(attachmentIndex, 1);
    }
  } else {
    await prisma.customerResponsibilityAction.updateMany({
      where: { id: actionId },
      data: { updatedAt: new Date() },
    });
  }

  const user = await getCurrentUser();
  if (user) {
    const meta = auditChangesMeta(
      changes,
      auditChangeValues(beforeValues, after, changes),
    );
    if (meta) {
      await logAudit(
        user.id,
        AUDIT_ACTIONS.UPDATE_RESPONSIBILITY_ACTION,
        "CustomerResponsibilityAction",
        actionId,
        meta,
      );
    }
  }

  return { ok: true, message: translations("errors.saved") };
}

async function handleAttachmentUpload(
  formData: FormData,
  entityType: string,
  entityId: string,
): Promise<boolean> {
  const file = formData.get("attachmentFile") as File | null;
  if (!file || !(file instanceof File) || file.size === 0) return false;

  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ALLOWED_ATTACHMENT_EXTS.includes(ext)) return false;

  if (file.size > MAX_ATTACHMENT_BYTES) return false;

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!validateMagicBytes(ext, buffer)) return false;

  const storageKey = toManagedStorageKey(
    `responsibility-${randomBytes(12).toString("hex")}.${ext}`,
  );

  await storage.save(storageKey, buffer);

  try {
    await prisma.attachment.create({
      data: {
        entityType,
        entityId,
        fileName: file.name,
        displayName: file.name,
        storageKey,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      },
    });
    return true;
  } catch (error: unknown) {
    console.error(
      "Failed to create responsibility attachment:",
      error instanceof Error ? error.message : String(error),
    );
    try {
      await storage.delete(storageKey);
    } catch {
      // storage cleanup failed — orphaned file will be swept by cron
    }
    return false;
  }
}

export async function removeResponsibilityAttachment(formData: FormData) {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);

  const attachmentId = getField(formData, "attachmentId");
  const vendorId = getField(formData, "vendorId");
  if (!attachmentId || !vendorId) return;

  const attachment = await prisma.attachment.findUnique({
    where: { id: attachmentId },
  });
  if (!attachment) return;

  if (attachment.entityType !== "CustomerResponsibilityAction") return;

  try {
    await storage.delete(attachment.storageKey);
  } catch {
    // file already gone
  }

  await prisma.attachment.delete({ where: { id: attachmentId } });
  await prisma.customerResponsibilityAction.updateMany({
    where: { id: attachment.entityId },
    data: { updatedAt: new Date() },
  });
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UPDATE_RESPONSIBILITY_ACTION,
      "CustomerResponsibilityAction",
      attachment.entityId,
      { changes: ["attachment"], fileName: attachment.fileName },
    );
  }
  revalidatePath(`/vendors/${vendorId}`);
}
