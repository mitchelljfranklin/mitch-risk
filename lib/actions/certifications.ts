"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import { requirePermission, getCurrentUser } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import {
  deleteCertification,
  getCertification,
  saveCertificationWithAttachment,
  type CertificationAttachmentInput,
} from "@/lib/db/certifications";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import {
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { getField } from "@/lib/utils";
import { certificationSchema } from "@/lib/schemas/certification";
import { listFrameworksWithSharedControls } from "@/lib/db/frameworks";
import { deleteAttachment, getAttachment } from "@/lib/db/certifications";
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

export type CertificationActionState =
  { ok: boolean; message: string } | undefined;

async function prepareAttachment(
  formData: FormData,
  messages: { fileType: string; fileTooLarge: string; fileInvalid: string },
): Promise<
  | {
      ok: true;
      attachment: CertificationAttachmentInput | null;
      buffer: Buffer | null;
    }
  | { ok: false; message: string }
> {
  const rawFile = formData.get("attachmentFile");
  if (!(rawFile instanceof File) || rawFile.size === 0) {
    return { ok: true, attachment: null, buffer: null };
  }
  const ext = getUploadExtension(rawFile.name);
  if (!ALLOWED_ATTACHMENT_EXTS.includes(ext)) {
    return { ok: false, message: messages.fileType };
  }
  if (rawFile.size > MAX_ATTACHMENT_BYTES) {
    return { ok: false, message: messages.fileTooLarge };
  }
  if (isDangerousUploadMime(rawFile.type)) {
    return { ok: false, message: messages.fileType };
  }
  const buffer = Buffer.from(await rawFile.arrayBuffer());
  if (!validateMagicBytes(ext, buffer)) {
    return { ok: false, message: messages.fileInvalid };
  }
  return {
    ok: true,
    buffer,
    attachment: {
      fileName: normalizeUploadFileName(rawFile.name),
      storageKey: toManagedStorageKey(
        `attachment-${randomBytes(12).toString("hex")}.${ext}`,
      ),
      mimeType: mimeTypeForExtension(ext),
      sizeBytes: rawFile.size,
    },
  };
}

export async function saveCertificationAction(
  previousState: CertificationActionState,
  formData: FormData,
): Promise<CertificationActionState> {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);
  const translations = await getTranslations("Vendors.certifications");

  const vendorId = getField(formData, "vendorId");
  const certificationId = getField(formData, "certificationId");
  if (!vendorId) {
    return { ok: false, message: translations("errors.missingVendor") };
  }

  const parsed = certificationSchema.safeParse({
    name: getField(formData, "name"),
    issuer: getField(formData, "issuer"),
    issuedDate: getField(formData, "issuedDate"),
    expiresDate: getField(formData, "expiresDate"),
    notes: getField(formData, "notes"),
  });
  if (!parsed.success) {
    return { ok: false, message: translations("errors.invalidInput") };
  }

  const existingCert = certificationId
    ? await getCertification(certificationId)
    : null;
  if (
    certificationId &&
    (!existingCert || existingCert.vendorId !== vendorId)
  ) {
    return { ok: false, message: translations("errors.wrongVendor") };
  }

  const user = await getCurrentUser();
  const prepared = await prepareAttachment(formData, {
    fileType: translations("errors.fileType"),
    fileTooLarge: translations("errors.fileTooLarge", {
      max: MAX_ATTACHMENT_BYTES / (1024 * 1024),
    }),
    fileInvalid: translations("errors.fileInvalid"),
  });
  if (!prepared.ok) {
    return { ok: false, message: prepared.message };
  }

  let pendingFileKey: string | null = prepared.attachment?.storageKey ?? null;
  if (prepared.attachment && prepared.buffer) {
    try {
      await storage.save(prepared.attachment.storageKey, prepared.buffer);
    } catch (error: unknown) {
      console.error(
        "Failed to store certification attachment:",
        error instanceof Error ? error.message : String(error),
      );
      return { ok: false, message: translations("errors.fileRecordFailed") };
    }
  }

  const submittedFrameworkName = getField(formData, "frameworkName").trim();
  let savedId: string;
  let created: boolean;
  let removedAttachmentKeys: string[] = [];
  let savedFrameworkName: string | null | undefined;
  try {
    const saved = await saveCertificationWithAttachment({
      vendorId,
      certificationId: certificationId || undefined,
      input: parsed.data,
      frameworkName: submittedFrameworkName,
      attachment: prepared.attachment ?? undefined,
    });
    savedId = saved.id;
    created = saved.created;
    removedAttachmentKeys = saved.removedAttachmentKeys;
    savedFrameworkName = saved.frameworkName;
    pendingFileKey = null;
  } catch (error: unknown) {
    console.error(
      "Failed to save certification:",
      error instanceof Error ? error.message : String(error),
    );
    if (pendingFileKey) {
      await storage.delete(pendingFileKey).catch(() => undefined);
    }
    return { ok: false, message: translations("errors.saveFailed") };
  }

  for (const storageKey of removedAttachmentKeys) {
    try {
      await storage.delete(storageKey);
    } catch (error: unknown) {
      console.error(
        "Failed to delete stale responsibility attachment:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  if (user) {
    if (created) {
      await logAuditBestEffort(
        user.id,
        AUDIT_ACTIONS.CREATE_CERTIFICATION,
        "VendorCertification",
        savedId,
      );
    } else if (existingCert) {
      const existingFrameworkName = existingCert.frameworkName ?? null;
      const afterFrameworkName =
        savedFrameworkName !== undefined
          ? savedFrameworkName
          : submittedFrameworkName || existingFrameworkName;
      const beforeValues = {
        ...existingCert,
        frameworkName: existingFrameworkName,
      } as unknown as Record<string, unknown>;
      const afterValues = {
        ...parsed.data,
        frameworkName: afterFrameworkName,
      } as unknown as Record<string, unknown>;
      const changes = changedAuditFields(beforeValues, afterValues, [
        "name",
        "issuer",
        "issuedDate",
        "expiresDate",
        "notes",
        "frameworkName",
      ]);
      const meta = auditChangesMeta(
        changes,
        auditChangeValues(beforeValues, afterValues, changes),
      );
      if (meta) {
        await logAuditBestEffort(
          user.id,
          AUDIT_ACTIONS.UPDATE_CERTIFICATION,
          "VendorCertification",
          savedId,
          meta,
        );
      }
    }
    if (prepared.attachment) {
      await logAuditBestEffort(
        user.id,
        AUDIT_ACTIONS.UPDATE_CERTIFICATION,
        "VendorCertification",
        savedId,
        { changes: ["attachment"], fileName: prepared.attachment.fileName },
      );
    }
  }

  return {
    ok: true,
    message: translations("errors.saved"),
  };
}

export async function deleteCertificationAction(formData: FormData) {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);
  const certificationId = getField(formData, "certificationId");
  if (!certificationId) {
    return;
  }
  const existing = await getCertification(certificationId);
  if (!existing) {
    return;
  }

  const attachmentKeys = await deleteCertification(certificationId);
  if (attachmentKeys === null) {
    return;
  }
  for (const storageKey of attachmentKeys) {
    try {
      await storage.delete(storageKey);
    } catch (error: unknown) {
      console.error(
        "Failed to delete certification attachment:",
        error instanceof Error ? error.message : String(error),
      );
      // file already gone; orphan sweep is the backstop
    }
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.DELETE_CERTIFICATION,
      "VendorCertification",
      certificationId,
      undefined,
      existing.name,
    );
  }
  revalidatePath(`/vendors/${existing.vendorId}`);
}

export async function removeAttachmentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);

  const attachmentId = getField(formData, "attachmentId");
  const vendorId = getField(formData, "vendorId");
  if (!attachmentId || !vendorId) return;

  const attachment = await getAttachment(attachmentId);
  if (!attachment) return;

  if (attachment.entityType === "Vendor") {
    if (attachment.entityId !== vendorId) return;
  } else if (attachment.entityType === "VendorCertification") {
    const certification = await getCertification(attachment.entityId);
    if (!certification || certification.vendorId !== vendorId) return;
  } else {
    return;
  }

  if (!(await deleteAttachment(attachmentId))) return;
  try {
    await storage.delete(attachment.storageKey);
  } catch (error: unknown) {
    console.error(
      "Failed to delete attachment storage:",
      error instanceof Error ? error.message : String(error),
    );
    // file already gone
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      attachment.entityType === "VendorCertification"
        ? AUDIT_ACTIONS.UPDATE_CERTIFICATION
        : AUDIT_ACTIONS.UPDATE_VENDOR,
      attachment.entityType,
      attachment.entityId,
      { changes: ["attachment"], fileName: attachment.fileName },
    );
  }
  const entityId =
    attachment.entityType === "VendorCertification"
      ? vendorId
      : attachment.entityId;
  revalidatePath(`/vendors/${entityId}`);
}

export async function getFrameworkOptionsAction(): Promise<{ name: string }[]> {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);
  return listFrameworksWithSharedControls();
}
