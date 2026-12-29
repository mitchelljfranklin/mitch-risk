"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import { requirePermission, getCurrentUser } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import {
  createCertification,
  deleteCertification,
  getCertification,
  deleteAttachmentsForEntity,
  listAttachments,
  updateCertification,
} from "@/lib/db/certifications";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import {
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { getField } from "@/lib/utils";
import { certificationSchema } from "@/lib/schemas/certification";
import { applySharedResponsibilityActions } from "@/lib/db/customer-responsibility";
import { listFrameworksWithSharedControls } from "@/lib/db/frameworks";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import {
  ALLOWED_ATTACHMENT_EXTS,
  MAX_ATTACHMENT_BYTES,
  validateMagicBytes,
} from "@/lib/upload-validation";

export type CertificationActionState =
  { ok: boolean; message: string } | undefined;

type AttachmentMessages = {
  fileType: string;
  fileTooLarge: string;
  fileInvalid: string;
  fileRecordFailed: string;
  fileUploaded: string;
};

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

  const user = await getCurrentUser();

  let savedId: string | undefined;

  if (certificationId) {
    const existingCert = await getCertification(certificationId);
    if (!existingCert || existingCert.vendorId !== vendorId) {
      return { ok: false, message: translations("errors.wrongVendor") };
    }
    await updateCertification(certificationId, parsed.data);
    savedId = certificationId;
    if (user) {
      const beforeValues = existingCert as unknown as Record<string, unknown>;
      const afterValues = parsed.data as unknown as Record<string, unknown>;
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
        await logAudit(
          user.id,
          AUDIT_ACTIONS.UPDATE_CERTIFICATION,
          "VendorCertification",
          certificationId,
          meta,
        );
      }
    }
  } else {
    const created = await createCertification(vendorId, parsed.data);
    savedId = created.id;
    if (user) {
      await logAudit(
        user.id,
        AUDIT_ACTIONS.CREATE_CERTIFICATION,
        "VendorCertification",
        created.id,
      );
    }
  }

  await applySharedResponsibilityActions(
    vendorId,
    savedId,
    getField(formData, "frameworkName"),
  );

  const attachmentFile = formData.get("attachmentFile");
  const attachmentResult = await handleAttachmentUpload(
    formData,
    "VendorCertification",
    savedId,
    {
      fileType: translations("errors.fileType"),
      fileTooLarge: translations("errors.fileTooLarge", {
        max: MAX_ATTACHMENT_BYTES / (1024 * 1024),
      }),
      fileInvalid: translations("errors.fileInvalid"),
      fileRecordFailed: translations("errors.fileRecordFailed"),
      fileUploaded: translations("errors.fileUploaded"),
    },
  );
  if (user && attachmentResult?.ok && attachmentFile instanceof File) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UPDATE_CERTIFICATION,
      "VendorCertification",
      savedId,
      { changes: ["attachment"], fileName: attachmentFile.name },
    );
  }
  const attachmentNote =
    attachmentResult && !attachmentResult.ok
      ? translations("errors.attachmentFailed", {
          reason: attachmentResult.message,
        })
      : "";

  return {
    ok: true,
    message: `${translations("errors.saved")}${attachmentNote}`,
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

  const attachments = await listAttachments(
    "VendorCertification",
    certificationId,
  );
  for (const attachment of attachments) {
    try {
      await storage.delete(attachment.storageKey);
    } catch (error: unknown) {
      console.error(
        "Failed to delete certification attachment:",
        error instanceof Error ? error.message : String(error),
      );
      // file already gone
    }
  }

  await deleteAttachmentsForEntity("VendorCertification", certificationId);
  const responsibilityAttachmentKeys =
    await deleteCertification(certificationId);
  for (const storageKey of responsibilityAttachmentKeys) {
    try {
      await storage.delete(storageKey);
    } catch (error: unknown) {
      console.error(
        "Failed to delete responsibility attachment:",
        error instanceof Error ? error.message : String(error),
      );
      // file already gone; orphan sweep is the backstop
    }
  }
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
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

async function handleAttachmentUpload(
  formData: FormData,
  entityType: string,
  entityId: string,
  messages: AttachmentMessages,
): Promise<{ ok: boolean; message: string } | undefined> {
  const file = formData.get("attachmentFile") as File | null;
  if (!file || !(file instanceof File) || file.size === 0) return undefined;

  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ALLOWED_ATTACHMENT_EXTS.includes(ext)) {
    return { ok: false, message: messages.fileType };
  }

  if (file.size > MAX_ATTACHMENT_BYTES) {
    return { ok: false, message: messages.fileTooLarge };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!validateMagicBytes(ext, buffer)) {
    return { ok: false, message: messages.fileInvalid };
  }
  const storageKey = toManagedStorageKey(
    `attachment-${randomBytes(12).toString("hex")}.${ext}`,
  );

  await storage.save(storageKey, buffer);

  try {
    await prisma.attachment.create({
      data: {
        entityType,
        entityId,
        fileName: file.name,
        storageKey,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      },
    });
  } catch (error: unknown) {
    console.error(
      "Failed to create attachment record:",
      error instanceof Error ? error.message : String(error),
    );
    try {
      await storage.delete(storageKey);
    } catch (cleanupError: unknown) {
      console.error(
        "Failed to clean up attachment storage:",
        cleanupError instanceof Error
          ? cleanupError.message
          : String(cleanupError),
      );
    }
    return { ok: false, message: messages.fileRecordFailed };
  }

  return { ok: true, message: messages.fileUploaded };
}

export async function removeAttachmentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);

  const attachmentId = getField(formData, "attachmentId");
  const vendorId = getField(formData, "vendorId");
  if (!attachmentId || !vendorId) return;

  const attachment = await prisma.attachment.findUnique({
    where: { id: attachmentId },
  });
  if (!attachment) return;

  if (attachment.entityType === "Vendor") {
    if (attachment.entityId !== vendorId) return;
  } else if (attachment.entityType === "VendorCertification") {
    const certification = await getCertification(attachment.entityId);
    if (!certification || certification.vendorId !== vendorId) return;
  } else {
    return;
  }

  try {
    await storage.delete(attachment.storageKey);
  } catch (error: unknown) {
    console.error(
      "Failed to delete attachment storage:",
      error instanceof Error ? error.message : String(error),
    );
    // file already gone
  }

  await prisma.attachment.delete({ where: { id: attachmentId } });
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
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
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  return listFrameworksWithSharedControls();
}
