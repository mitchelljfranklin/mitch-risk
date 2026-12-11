"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Prisma } from "../../prisma/generated/prisma/client";

import { requirePermission, getCurrentUser } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  createVendor,
  deleteVendor,
  exportAllVendors,
  getVendorAuditSnapshot,
  getVendorName,
  listVendors,
  updateVendor,
} from "@/lib/db/vendors";
import {
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import { getField, isValidIsoDateString } from "@/lib/utils";
import { resolveListPageSize } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import {
  ALLOWED_ATTACHMENT_EXTS,
  MAX_ATTACHMENT_BYTES,
  validateMagicBytes,
} from "@/lib/upload-validation";
import { parseCsvWithHeaders } from "@/lib/csv-parser";
import { applySharedResponsibilityActions } from "@/lib/db/customer-responsibility";
import { buildVendorCsv } from "@/lib/vendor-csv";
import {
  VENDOR_SORTS,
  VENDOR_TIERS,
  vendorSchema,
  vendorCsvRowSchema,
  type VendorInput,
  type VendorSort,
} from "@/lib/schemas/vendor";

export type VendorFormState =
  { error: string } | { ok: true; message: string } | undefined;

const VENDOR_AUDIT_FIELDS = [
  "name",
  "externalId",
  "contactName",
  "contactEmail",
  "tier",
  "website",
  "notes",
  "serviceDescription",
  "dataSensitivity",
  "contractRenewalDate",
  "contractValue",
  "geographicRisk",
  "ownerId",
  "tags",
] as const;

function isDuplicateExternalId(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function createVendorAction(
  previousState: VendorFormState,
  formData: FormData,
): Promise<VendorFormState> {
  await requirePermission(PERMISSIONS.VENDORS_CREATE);
  const translations = await getTranslations("Vendors.errors");
  const parsed = vendorSchema.safeParse({
    name: getField(formData, "name"),
    externalId: getField(formData, "externalId"),
    contactName: getField(formData, "contactName"),
    contactEmail: getField(formData, "contactEmail"),
    tier: getField(formData, "tier"),
    website: getField(formData, "website"),
    notes: getField(formData, "notes"),
    serviceDescription: getField(formData, "serviceDescription"),
    dataSensitivity: getField(formData, "dataSensitivity"),
    contractRenewalDate: getField(formData, "contractRenewalDate"),
    contractValue: getField(formData, "contractValue"),
    geographicRisk: getField(formData, "geographicRisk"),
    tags: getField(formData, "tags")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    ownerId: getField(formData, "ownerId"),
  });
  if (!parsed.success) {
    return { error: translations("invalidInput") };
  }

  let vendor;
  try {
    vendor = await createVendor(parsed.data);
  } catch (error: unknown) {
    if (isDuplicateExternalId(error)) {
      return {
        error: translations("duplicateExternalId"),
      };
    }
    throw error;
  }

  const user = await getCurrentUser();
  if (user) {
    await logAudit(user.id, AUDIT_ACTIONS.CREATE_VENDOR, "Vendor", vendor.id);
  }
  redirect(`/vendors/${vendor.id}?created=1`);
}

export async function updateVendorAction(
  previousState: VendorFormState,
  formData: FormData,
): Promise<VendorFormState> {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);
  const translations = await getTranslations("Vendors.errors");
  const vendorId = getField(formData, "vendorId");
  const parsed = vendorSchema.safeParse({
    name: getField(formData, "name"),
    externalId: getField(formData, "externalId"),
    contactName: getField(formData, "contactName"),
    contactEmail: getField(formData, "contactEmail"),
    tier: getField(formData, "tier"),
    website: getField(formData, "website"),
    notes: getField(formData, "notes"),
    serviceDescription: getField(formData, "serviceDescription"),
    dataSensitivity: getField(formData, "dataSensitivity"),
    contractRenewalDate: getField(formData, "contractRenewalDate"),
    contractValue: getField(formData, "contractValue"),
    geographicRisk: getField(formData, "geographicRisk"),
    tags: getField(formData, "tags")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    ownerId: getField(formData, "ownerId"),
  });
  if (!parsed.success) {
    return { error: translations("invalidInput") };
  }
  const before = await getVendorAuditSnapshot(vendorId);
  try {
    await updateVendor(vendorId, parsed.data);
  } catch (error: unknown) {
    if (isDuplicateExternalId(error)) {
      return {
        error: translations("duplicateExternalId"),
      };
    }
    throw error;
  }
  const beforeValues = (before ?? {}) as unknown as Record<string, unknown>;
  const afterValues = parsed.data as unknown as Record<string, unknown>;
  const changes = before
    ? changedAuditFields(beforeValues, afterValues, VENDOR_AUDIT_FIELDS)
    : [...VENDOR_AUDIT_FIELDS];
  const meta = auditChangesMeta(
    changes,
    auditChangeValues(beforeValues, afterValues, changes),
  );
  const user = await getCurrentUser();
  if (user && meta) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UPDATE_VENDOR,
      "Vendor",
      vendorId,
      meta,
    );
  }
  return { ok: true, message: translations("vendorUpdated") };
}

export async function deleteVendorAction(formData: FormData) {
  await requirePermission(PERMISSIONS.VENDORS_DELETE);
  const vendorId = getField(formData, "vendorId");
  const vendor = await getVendorName(vendorId);
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.DELETE_VENDOR,
      "Vendor",
      vendorId,
      undefined,
      vendor?.name ?? vendorId,
    );
  }
  await deleteVendor(vendorId);
  redirect("/vendors");
}

export async function exportAllVendorsCsvAction(): Promise<string> {
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const vendors = await exportAllVendors();
  return buildVendorCsv(vendors);
}

export async function exportVendorsPageCsvAction(input: {
  query?: string;
  tier?: string;
  sort?: string;
  pageSize?: string | number;
  page?: number;
}): Promise<string> {
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const sort: VendorSort =
    input.sort && Object.hasOwn(VENDOR_SORTS, input.sort)
      ? (input.sort as VendorSort)
      : "name";
  const tier =
    input.tier && (VENDOR_TIERS as readonly string[]).includes(input.tier)
      ? input.tier
      : undefined;
  const { vendors } = await listVendors({
    query: input.query,
    tier,
    sort,
    pageSize: resolveListPageSize(input.pageSize),
    page: input.page,
  });
  return buildVendorCsv(vendors);
}

export type VendorsImportState =
  | { ok: true; message: string; count: number; errors?: undefined }
  | { ok: false; error: string; count?: undefined }
  | undefined;

export async function importVendorsAction(
  previousState: VendorsImportState,
  formData: FormData,
): Promise<VendorsImportState> {
  const actor = await requirePermission(PERMISSIONS.VENDORS_CREATE);
  const translations = await getTranslations("VendorImport");

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: translations("errors.noFile") };
  }

  if (file.size > 1_000_000) {
    return { ok: false, error: translations("errors.fileTooLarge") };
  }

  const text = await file.text();
  const rows = parseCsvWithHeaders(text);
  if (rows.length === 0) {
    return { ok: false, error: translations("errors.noRows") };
  }

  const vendorRows: { id: string; input: VendorInput }[] = [];
  const rowErrors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    const parsed = vendorCsvRowSchema.safeParse({
      id: raw.id ?? raw.ID ?? "",
      name: raw.name ?? "",
      externalId: raw.externalid ?? raw.externalId ?? "",
      contactName: raw.contactname ?? raw.contactName ?? "",
      contactEmail: raw.contactemail ?? raw.contactEmail ?? "",
      tier: raw.tier ?? "",
      website: raw.website ?? "",
      notes: raw.notes ?? "",
      serviceDescription:
        raw.servicedescription ?? raw.serviceDescription ?? "",
      dataSensitivity: raw.datasensitivity ?? raw.dataSensitivity ?? "",
      contractRenewalDate:
        raw.contractrenewaldate ?? raw.contractRenewalDate ?? "",
      contractValue: raw.contractvalue ?? raw.contractValue ?? "",
      geographicRisk: raw.geographicrisk ?? raw.geographicRisk ?? "",
      tags: raw.tags ?? "",
    });

    if (parsed.success) {
      vendorRows.push({
        id: parsed.data.id,
        input: {
          name: parsed.data.name,
          externalId: parsed.data.externalId || undefined,
          contactName: parsed.data.contactName,
          contactEmail: parsed.data.contactEmail,
          tier: parsed.data.tier as VendorInput["tier"],
          website: parsed.data.website,
          notes: parsed.data.notes,
          serviceDescription: parsed.data.serviceDescription,
          dataSensitivity: parsed.data
            .dataSensitivity as VendorInput["dataSensitivity"],
          contractRenewalDate: parsed.data.contractRenewalDate,
          contractValue: parsed.data.contractValue,
          geographicRisk: parsed.data.geographicRisk,
          tags: parsed.data.tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
          ownerId: "",
        },
      });
    } else {
      const issue = parsed.error.issues[0];
      let rowMessage: string;
      if (issue?.path[0] === "name") {
        rowMessage = translations("errors.rowNameRequired", { row: i + 2 });
      } else if (issue?.path[0] === "contactEmail") {
        rowMessage = translations("errors.rowContactEmailRequired", {
          row: i + 2,
        });
      } else {
        rowMessage = translations("errors.rowInvalid", { row: i + 2 });
      }
      rowErrors.push(rowMessage);
    }
  }

  if (vendorRows.length === 0) {
    return {
      ok: false,
      error: translations("errors.noValidVendors", {
        reason: rowErrors[0] ?? translations("errors.unknown"),
      }),
    };
  }

  // Preload every possible match in two queries instead of per-row lookups.
  // Import rows that match an existing vendor take the UPDATE path and can
  // rewrite any vendor regardless of owner. That is an edit privilege, not a
  // create privilege, so detect matches up front and refuse before writing.
  const explicitIds = [
    ...new Set(vendorRows.filter((row) => row.id).map((row) => row.id)),
  ];
  const externalIdCandidates = [
    ...new Set(
      vendorRows
        .map((row) => row.input.externalId)
        .filter((externalId): externalId is string => Boolean(externalId)),
    ),
  ];
  const [existingByIdRows, existingByExternalRows] = await Promise.all([
    explicitIds.length > 0
      ? prisma.vendor.findMany({
          where: { id: { in: explicitIds } },
          select: { id: true },
        })
      : Promise.resolve([] as { id: string }[]),
    externalIdCandidates.length > 0
      ? prisma.vendor.findMany({
          where: { externalId: { in: externalIdCandidates } },
          select: { id: true, externalId: true },
        })
      : Promise.resolve([] as { id: string; externalId: string | null }[]),
  ]);
  const vendorsById = new Set(existingByIdRows.map((vendor) => vendor.id));
  const vendorIdsByExternalId = new Map(
    existingByExternalRows.flatMap((vendor) =>
      vendor.externalId ? [[vendor.externalId, vendor.id] as const] : [],
    ),
  );
  const touchesExistingVendors =
    explicitIds.some((id) => vendorsById.has(id)) ||
    externalIdCandidates.some((externalId) =>
      vendorIdsByExternalId.has(externalId),
    );
  if (touchesExistingVendors) {
    const canEdit = actor.permissions.includes(PERMISSIONS.VENDORS_EDIT);
    if (!canEdit) {
      return {
        ok: false,
        error: translations("errors.updateRequiresEdit"),
      };
    }
  }

  let createdCount = 0;
  let updatedCount = 0;
  const user = await getCurrentUser();
  const auditWrites: Promise<unknown>[] = [];

  for (const { id, input } of vendorRows) {
    try {
      const existingId =
        id && vendorsById.has(id)
          ? id
          : input.externalId
            ? vendorIdsByExternalId.get(input.externalId)
            : undefined;
      if (existingId) {
        await updateVendor(existingId, input);
        if (user) {
          auditWrites.push(
            logAudit(
              user.id,
              AUDIT_ACTIONS.UPDATE_VENDOR,
              "Vendor",
              existingId,
            ),
          );
        }
        updatedCount++;
        continue;
      }
      const vendor = await createVendor(input);
      if (user) {
        auditWrites.push(
          logAudit(user.id, AUDIT_ACTIONS.IMPORT_VENDOR, "Vendor", vendor.id),
        );
      }
      createdCount++;
    } catch (error: unknown) {
      if (isDuplicateExternalId(error)) {
        rowErrors.push(
          translations("errors.duplicateExternalId", { name: input.name }),
        );
      } else {
        rowErrors.push(
          translations("errors.rowFailed", {
            name: input.name,
            reason:
              error instanceof Error
                ? error.message
                : translations("errors.unknown"),
          }),
        );
      }
    }
  }
  await Promise.all(auditWrites);

  const parts: string[] = [];
  if (createdCount > 0) {
    parts.push(translations("errors.created", { count: createdCount }));
  }
  if (updatedCount > 0) {
    parts.push(translations("errors.updated", { count: updatedCount }));
  }
  if (rowErrors.length > 0) {
    parts.push(translations("errors.skipped", { count: rowErrors.length }));
  }

  return {
    ok: true,
    message: translations("errors.importComplete", {
      summary: parts.join(", "),
    }),
    count: createdCount + updatedCount,
  };
}

export async function addVendorAttachmentAction(
  formData: FormData,
): Promise<{ ok: boolean; message: string }> {
  const user = await requirePermission(PERMISSIONS.VENDORS_EDIT);
  const translations = await getTranslations("Vendors.errors");

  const vendorId = getField(formData, "vendorId");
  const file = formData.get("attachmentFile") as File | null;

  if (!vendorId || !file || !(file instanceof File) || file.size === 0) {
    return { ok: false, message: translations("noFile") };
  }

  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ALLOWED_ATTACHMENT_EXTS.includes(extension)) {
    return { ok: false, message: translations("fileTypeNotAllowed") };
  }

  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      message: translations("fileTooLarge", {
        max: MAX_ATTACHMENT_BYTES / (1024 * 1024),
      }),
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!validateMagicBytes(extension, buffer)) {
    return { ok: false, message: translations("fileTypeNotAccepted") };
  }
  const storageKey = toManagedStorageKey(
    `attachment-${randomBytes(12).toString("hex")}.${extension}`,
  );

  await storage.save(storageKey, buffer);

  await prisma.attachment.create({
    data: {
      entityType: "Vendor",
      entityId: vendorId,
      fileName: file.name,
      storageKey,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
    },
  });

  if (user) {
    await logAudit(user.id, AUDIT_ACTIONS.UPDATE_VENDOR, "Vendor", vendorId, {
      changes: ["attachment"],
      fileName: file.name,
    });
  }

  revalidatePath(`/vendors/${vendorId}`);
  return { ok: true, message: translations("fileUploaded") };
}

export async function removeVendorAttachmentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);

  const attachmentId = getField(formData, "attachmentId");
  const vendorId = getField(formData, "vendorId");
  if (!attachmentId || !vendorId) return;

  const attachment = await prisma.attachment.findUnique({
    where: { id: attachmentId },
  });
  if (
    !attachment ||
    attachment.entityType !== "Vendor" ||
    attachment.entityId !== vendorId
  ) {
    return;
  }

  try {
    await storage.delete(attachment.storageKey);
  } catch {
    // file already gone
  }

  await prisma.attachment.delete({ where: { id: attachmentId } });
  const user = await getCurrentUser();
  if (user) {
    await logAudit(user.id, AUDIT_ACTIONS.UPDATE_VENDOR, "Vendor", vendorId, {
      changes: ["attachment"],
      fileName: attachment.fileName,
    });
  }
  revalidatePath(`/vendors/${vendorId}`);
}
async function handleGeneralAttachment(
  formData: FormData,
  vendorId: string,
  evidenceId: string,
  evidence: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    assessmentId: string;
  },
  newKey: string,
  user: { id: string } | null,
  message: string,
) {
  const displayName = getField(formData, "displayName").trim();
  const notes = getField(formData, "notes").trim() || undefined;

  await prisma.attachment.create({
    data: {
      entityType: "Vendor",
      entityId: vendorId,
      fileName: evidence.fileName,
      storageKey: newKey,
      mimeType: evidence.mimeType,
      sizeBytes: evidence.sizeBytes,
      displayName: displayName || evidence.fileName,
      notes,
    },
  });

  if (user) {
    await logAudit(user.id, AUDIT_ACTIONS.UPDATE_VENDOR, "Vendor", vendorId, {
      note: "Attached evidence to vendor",
      evidenceId,
    });
  }

  revalidatePath(`/assessments/${evidence.assessmentId}`);
  revalidatePath(`/vendors/${vendorId}`);

  return { ok: true, message } as const;
}

type CertificationAttachmentMessages = {
  nameRequired: string;
  expiryRequired: string;
  invalidExpiry: string;
  added: (name: string) => string;
};

async function handleCertificationAttachment(
  formData: FormData,
  vendorId: string,
  evidence: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    assessmentId: string;
  },
  newKey: string,
  user: { id: string } | null,
  messages: CertificationAttachmentMessages,
) {
  const name = getField(formData, "name").trim();
  const issuer = getField(formData, "issuer").trim() || undefined;
  const expiresDate = getField(formData, "expiresDate");
  const notes = getField(formData, "notes").trim() || undefined;
  const displayName = getField(formData, "displayName").trim();
  const frameworkName = getField(formData, "frameworkName").trim() || undefined;

  if (!name) return { ok: false, message: messages.nameRequired };
  if (!expiresDate) return { ok: false, message: messages.expiryRequired };
  // Validate before any write - a garbage date previously crashed after the
  // storage copy had already happened.
  if (!isValidIsoDateString(expiresDate)) {
    return { ok: false, message: messages.invalidExpiry };
  }

  await prisma.$transaction(async (tx) => {
    const certification = await tx.vendorCertification.create({
      data: {
        vendorId,
        name,
        issuer,
        expiresDate: new Date(expiresDate),
        notes,
      },
    });

    await applySharedResponsibilityActions(
      vendorId,
      certification.id,
      frameworkName,
      tx,
    );

    await tx.attachment.create({
      data: {
        entityType: "VendorCertification",
        entityId: certification.id,
        fileName: evidence.fileName,
        storageKey: newKey,
        mimeType: evidence.mimeType,
        sizeBytes: evidence.sizeBytes,
        displayName: displayName || evidence.fileName,
      },
    });

    if (user) {
      await logAudit(user.id, AUDIT_ACTIONS.UPDATE_VENDOR, "Vendor", vendorId, {
        note: "Created certification with attached evidence",
        certificationId: certification.id,
      });
    }
  });

  revalidatePath(`/assessments/${evidence.assessmentId}`);
  revalidatePath(`/vendors/${vendorId}`);

  return {
    ok: true,
    message: messages.added(name),
  };
}

export async function attachEvidenceToCertificationAction(
  _previousState: { ok: boolean; message: string } | undefined,
  formData: FormData,
): Promise<{ ok: boolean; message: string }> {
  const user = await requirePermission(PERMISSIONS.VENDORS_EDIT);
  const translations = await getTranslations("Vendors.errors");
  const certificationTranslations = await getTranslations(
    "Vendors.certifications",
  );

  const evidenceId = getField(formData, "evidenceId");
  const attachType = getField(formData, "attachType");

  if (!evidenceId) {
    return {
      ok: false,
      message: certificationTranslations("errors.missingEvidence"),
    };
  }

  const evidence = await prisma.evidence.findUnique({
    where: { id: evidenceId },
    include: { assessment: { select: { vendorId: true } } },
  });
  if (!evidence) {
    return {
      ok: false,
      message: certificationTranslations("errors.evidenceNotFound"),
    };
  }
  if (!hasPermission(user.permissions, PERMISSIONS.ASSESSMENTS_VIEW)) {
    return {
      ok: false,
      message: certificationTranslations("errors.evidenceNotFound"),
    };
  }

  const vendorId = evidence.assessment.vendorId;
  const file = await storage.read(evidence.storageKey);
  const ext = evidence.fileName.split(".").pop() ?? "dat";
  const newKey = toManagedStorageKey(
    `attachment-${randomBytes(12).toString("hex")}.${ext}`,
  );

  await storage.save(newKey, file);

  if (attachType === "general") {
    return handleGeneralAttachment(
      formData,
      vendorId,
      evidenceId,
      evidence,
      newKey,
      user,
      translations("fileAttached"),
    );
  }

  return handleCertificationAttachment(
    formData,
    vendorId,
    evidence,
    newKey,
    user,
    {
      nameRequired: certificationTranslations("errors.nameRequired"),
      expiryRequired: certificationTranslations("errors.expiryRequired"),
      invalidExpiry: certificationTranslations("errors.invalidExpiry"),
      added: (name) => certificationTranslations("errors.added", { name }),
    },
  );
}
