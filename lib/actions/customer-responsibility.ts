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
import { lockVendorRow } from "@/lib/db/vendors";
import { getField } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import {
  ALLOWED_ATTACHMENT_EXTS,
  MAX_ATTACHMENT_BYTES,
  isDangerousUploadMime,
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

  const existing = await getActionForAudit(actionId);
  if (!existing || existing.vendorId !== vendorId) {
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
    if (status !== existing.status) {
      data.completedAt = status === "COMPLETED" ? new Date() : null;
    }
  }

  if (formData.has("assignedToId")) {
    if (assignedToId && assignedToId !== existing.assignedToId) {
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

  const preparedAttachment = await prepareAttachmentUpload(formData);
  if (!preparedAttachment.ok) {
    return { ok: false, message: translations("errors.uploadFailed") };
  }

  const after: Record<string, unknown> = {};
  if ("status" in data) after.status = data.status;
  if ("completedAt" in data) after.completedAt = data.completedAt;
  if ("assignedToId" in data) after.assignedToId = data.assignedToId;
  if ("notes" in data) after.notes = data.notes;
  const beforeValues = existing as unknown as Record<string, unknown>;
  const changes = changedAuditFields(beforeValues, after, Object.keys(after));
  if (preparedAttachment.attachment) {
    changes.push("attachment");
  }

  if (changes.length === 0) {
    return { ok: false, message: translations("errors.noChanges") };
  }

  const attachment = preparedAttachment.attachment;
  if (attachment) {
    try {
      await storage.save(attachment.storageKey, attachment.buffer);
    } catch (error: unknown) {
      console.error(
        "Failed to store responsibility attachment:",
        error instanceof Error ? error.message : String(error),
      );
      return { ok: false, message: translations("errors.uploadFailed") };
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      if (attachment && !(await lockVendorRow(tx, existing.vendorId))) {
        throw new Error("Vendor not found");
      }
      if (Object.keys(data).length > 0) {
        await updateAction(actionId, data, tx);
      }
      if (attachment) {
        await tx.attachment.create({
          data: {
            entityType: "CustomerResponsibilityAction",
            entityId: actionId,
            fileName: attachment.file.name,
            displayName: attachment.file.name,
            storageKey: attachment.storageKey,
            mimeType: attachment.file.type || "application/octet-stream",
            sizeBytes: attachment.file.size,
          },
        });
        await tx.customerResponsibilityAction.updateMany({
          where: { id: actionId },
          data: { updatedAt: new Date() },
        });
      }
    });
  } catch (error: unknown) {
    if (attachment) {
      console.error(
        "Failed to save responsibility attachment:",
        error instanceof Error ? error.message : String(error),
      );
      try {
        await storage.delete(attachment.storageKey);
      } catch {
        // storage cleanup failed - orphaned file will be swept by cron
      }
      return { ok: false, message: translations("errors.uploadFailed") };
    }
    throw error;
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

type PreparedAttachment = {
  file: File;
  buffer: Buffer;
  storageKey: string;
};

type PreparedAttachmentResult =
  { ok: true; attachment: PreparedAttachment | null } | { ok: false };

async function prepareAttachmentUpload(
  formData: FormData,
): Promise<PreparedAttachmentResult> {
  const file = formData.get("attachmentFile");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: true, attachment: null };
  }

  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ALLOWED_ATTACHMENT_EXTS.includes(ext)) return { ok: false };

  if (isDangerousUploadMime(file.type)) return { ok: false };

  if (file.size > MAX_ATTACHMENT_BYTES) return { ok: false };

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!validateMagicBytes(ext, buffer)) return { ok: false };

  return {
    ok: true,
    attachment: {
      file,
      buffer,
      storageKey: toManagedStorageKey(
        `responsibility-${randomBytes(12).toString("hex")}.${ext}`,
      ),
    },
  };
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

  const action = await prisma.customerResponsibilityAction.findUnique({
    where: { id: attachment.entityId },
    select: { vendorId: true },
  });
  if (!action || action.vendorId !== vendorId) return;

  await prisma.attachment.delete({ where: { id: attachmentId } });
  try {
    await storage.delete(attachment.storageKey);
  } catch {
    // file already gone
  }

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
