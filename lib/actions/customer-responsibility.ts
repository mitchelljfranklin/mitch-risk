"use server";

import { revalidatePath } from "next/cache";
import { randomBytes } from "crypto";
import { getTranslations } from "next-intl/server";

import { requirePermission, getCurrentUser } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import {
  getActionForAudit,
  removeResponsibilityActionAttachment,
  updateResponsibilityActionWithAttachment,
} from "@/lib/db/customer-responsibility";
import {
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { getAssignableUser } from "@/lib/db/users";
import {
  CUSTOMER_RESPONSIBILITY_NOTES_MAX_LENGTH,
  customerResponsibilityNotesSchema,
} from "@/lib/schemas/certification";
import { getField } from "@/lib/utils";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import {
  getUploadExtension,
  normalizeUploadFileName,
} from "@/lib/upload-filename";
import {
  ALLOWED_ATTACHMENT_EXTS,
  MAX_ATTACHMENT_BYTES,
  isDangerousUploadMime,
  mimeTypeForExtension,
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
    const parsedNotes = customerResponsibilityNotesSchema.safeParse(notes);
    if (!parsedNotes.success) {
      return {
        ok: false,
        message: translations("errors.notesTooLong", {
          max: CUSTOMER_RESPONSIBILITY_NOTES_MAX_LENGTH,
        }),
      };
    }
    data.notes = parsedNotes.data || null;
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

  let updated = false;
  try {
    updated = await updateResponsibilityActionWithAttachment({
      actionId,
      vendorId: existing.vendorId,
      data: data as Parameters<
        typeof updateResponsibilityActionWithAttachment
      >[0]["data"],
      ...(attachment
        ? {
            attachment: {
              fileName: attachment.fileName,
              storageKey: attachment.storageKey,
              mimeType: mimeTypeForExtension(attachment.extension),
              sizeBytes: attachment.file.size,
            },
          }
        : {}),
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
  if (!updated) {
    if (attachment) {
      try {
        await storage.delete(attachment.storageKey);
      } catch {
        // storage cleanup failed - orphaned file will be swept by cron
      }
    }
    return { ok: false, message: translations("errors.missingFields") };
  }

  const user = await getCurrentUser();
  if (user) {
    const meta = auditChangesMeta(
      changes,
      auditChangeValues(beforeValues, after, changes),
    );
    if (meta) {
      await logAuditBestEffort(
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
  fileName: string;
  buffer: Buffer;
  storageKey: string;
  extension: string;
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

  const ext = getUploadExtension(file.name);
  if (!ALLOWED_ATTACHMENT_EXTS.includes(ext)) return { ok: false };

  if (isDangerousUploadMime(file.type)) return { ok: false };

  if (file.size > MAX_ATTACHMENT_BYTES) return { ok: false };

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!validateMagicBytes(ext, buffer)) return { ok: false };

  return {
    ok: true,
    attachment: {
      file,
      fileName: normalizeUploadFileName(file.name),
      buffer,
      storageKey: toManagedStorageKey(
        `responsibility-${randomBytes(12).toString("hex")}.${ext}`,
      ),
      extension: ext,
    },
  };
}

export async function removeResponsibilityAttachment(formData: FormData) {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);

  const attachmentId = getField(formData, "attachmentId");
  const vendorId = getField(formData, "vendorId");
  if (!attachmentId || !vendorId) return;

  const attachment = await removeResponsibilityActionAttachment({
    attachmentId,
    vendorId,
  });
  if (!attachment) return;

  try {
    await storage.delete(attachment.storageKey);
  } catch {
    // file already gone
  }

  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.UPDATE_RESPONSIBILITY_ACTION,
      "CustomerResponsibilityAction",
      attachment.entityId,
      { changes: ["attachment"], fileName: attachment.fileName },
    );
  }
  revalidatePath(`/vendors/${vendorId}`);
}
