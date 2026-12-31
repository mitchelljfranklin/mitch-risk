"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import {
  requirePermission,
  requireAnyPermission,
  getCurrentUser,
} from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  createVendor,
  createVendorAttachmentWithLock,
  deleteVendor,
  exportAllVendors,
  findExistingVendorMatches,
  getVendorAuditSnapshot,
  getVendorName,
  listVendors,
  updateVendor,
} from "@/lib/db/vendors";
import {
  createCertificationWithAttachmentAndLock,
  deleteAttachment,
  getAttachment,
} from "@/lib/db/certifications";
import { getEvidenceWithAssessmentVendor } from "@/lib/db/assessments";
import {
  VENDOR_AUDIT_FIELDS,
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import { findAssignableUsersByEmails, getAssignableUser } from "@/lib/db/users";
import { getField } from "@/lib/utils";
import {
  isPrismaForeignKeyConstraintError,
  isPrismaNotFoundOrReferenceError,
  isPrismaUniqueConstraintError,
} from "@/lib/prisma-errors";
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
import { parseCsvWithHeaders } from "@/lib/csv-parser";
import { buildVendorCsv } from "@/lib/vendor-csv";
import { parseVendorListFilters } from "@/lib/schemas/list-filters";
import {
  vendorSchema,
  vendorCsvRowSchema,
  vendorSortAllowed,
  attachmentDisplayNameSchema,
  attachmentNotesSchema,
  type VendorCsvRow,
  type VendorInput,
} from "@/lib/schemas/vendor";
import { certificationSchema } from "@/lib/schemas/certification";
import {
  normalizeOptionalSelectValue,
  UNASSIGNED_SELECT_VALUE,
  UNSPECIFIED_SELECT_VALUE,
} from "@/lib/select-values";

export type SavedVendorValues = {
  name: string;
  externalId: string;
  contactName: string;
  contactEmail: string;
  tier: string;
  website: string;
  notes: string;
  serviceDescription: string;
  dataSensitivity: string;
  contractRenewalDate: string;
  contractValue: string;
  geographicRisk: string;
  tags: string;
  ownerId: string;
};

export type VendorFormState =
  | { error: string }
  | { ok: true; message: string; savedVendor?: SavedVendorValues }
  | undefined;

function buildSavedVendorValues(data: VendorInput): SavedVendorValues {
  return {
    name: data.name,
    externalId: data.externalId ?? "",
    contactName: data.contactName ?? "",
    contactEmail: data.contactEmail,
    tier: data.tier ?? "",
    website: data.website ?? "",
    notes: data.notes ?? "",
    serviceDescription: data.serviceDescription ?? "",
    dataSensitivity: data.dataSensitivity ?? "",
    contractRenewalDate: data.contractRenewalDate ?? "",
    contractValue: data.contractValue ?? "",
    geographicRisk: data.geographicRisk ?? "",
    tags: (data.tags ?? []).join(", "),
    ownerId: data.ownerId ?? "",
  };
}

function normalizeOwnerIdField(formData: FormData): string {
  return normalizeOptionalSelectValue(
    getField(formData, "ownerId"),
    UNASSIGNED_SELECT_VALUE,
  );
}

function normalizeUnspecifiedField(formData: FormData, field: string): string {
  return normalizeOptionalSelectValue(
    getField(formData, field),
    UNSPECIFIED_SELECT_VALUE,
  );
}

function isDuplicateExternalId(error: unknown): boolean {
  return isPrismaUniqueConstraintError(error);
}

function isInvalidVendorReference(error: unknown): boolean {
  return (
    isPrismaForeignKeyConstraintError(error) ||
    isPrismaNotFoundOrReferenceError(error)
  );
}

async function hasAssignableOwner(
  ownerId: string | undefined,
): Promise<boolean> {
  if (!ownerId) return true;
  return Boolean(await getAssignableUser(ownerId));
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
    tier: normalizeUnspecifiedField(formData, "tier"),
    website: getField(formData, "website"),
    notes: getField(formData, "notes"),
    serviceDescription: getField(formData, "serviceDescription"),
    dataSensitivity: normalizeUnspecifiedField(formData, "dataSensitivity"),
    contractRenewalDate: getField(formData, "contractRenewalDate"),
    contractValue: normalizeUnspecifiedField(formData, "contractValue"),
    geographicRisk: normalizeUnspecifiedField(formData, "geographicRisk"),
    tags: getField(formData, "tags")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    ownerId: normalizeOwnerIdField(formData),
  });
  if (!parsed.success) {
    return { error: translations("invalidInput") };
  }
  if (!(await hasAssignableOwner(parsed.data.ownerId))) {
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
    if (isInvalidVendorReference(error)) {
      return { error: translations("invalidInput") };
    }
    throw error;
  }

  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.CREATE_VENDOR,
      "Vendor",
      vendor.id,
    );
    if (!hasPermission(user.permissions, PERMISSIONS.VENDORS_VIEW)) {
      return {
        ok: true,
        message: translations("vendorCreated"),
        savedVendor: buildSavedVendorValues(parsed.data),
      };
    }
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
    tier: normalizeUnspecifiedField(formData, "tier"),
    website: getField(formData, "website"),
    notes: getField(formData, "notes"),
    serviceDescription: getField(formData, "serviceDescription"),
    dataSensitivity: normalizeUnspecifiedField(formData, "dataSensitivity"),
    contractRenewalDate: getField(formData, "contractRenewalDate"),
    contractValue: normalizeUnspecifiedField(formData, "contractValue"),
    geographicRisk: normalizeUnspecifiedField(formData, "geographicRisk"),
    tags: getField(formData, "tags")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    ownerId: normalizeOwnerIdField(formData),
  });
  if (!parsed.success) {
    return { error: translations("invalidInput") };
  }
  const before = await getVendorAuditSnapshot(vendorId);
  const ownerChanged = parsed.data.ownerId !== (before?.ownerId ?? "");
  if (
    parsed.data.ownerId &&
    ownerChanged &&
    !(await hasAssignableOwner(parsed.data.ownerId))
  ) {
    return { error: translations("invalidInput") };
  }
  try {
    await updateVendor(vendorId, parsed.data);
  } catch (error: unknown) {
    if (isDuplicateExternalId(error)) {
      return {
        error: translations("duplicateExternalId"),
      };
    }
    if (isInvalidVendorReference(error)) {
      return { error: translations("invalidInput") };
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
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.UPDATE_VENDOR,
      "Vendor",
      vendorId,
      meta,
    );
  }
  return {
    ok: true,
    message: translations("vendorUpdated"),
    savedVendor: buildSavedVendorValues(parsed.data),
  };
}

export async function deleteVendorAction(formData: FormData) {
  await requirePermission(PERMISSIONS.VENDORS_DELETE);
  const vendorId = getField(formData, "vendorId");
  const vendor = await getVendorName(vendorId);
  if (!vendor) return;
  try {
    await deleteVendor(vendorId);
  } catch (error: unknown) {
    if (isInvalidVendorReference(error)) return;
    throw error;
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.DELETE_VENDOR,
      "Vendor",
      vendorId,
      undefined,
      vendor.name,
    );
  }
  redirect("/vendors");
}

export async function exportAllVendorsCsvAction(): Promise<string> {
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const vendors = await exportAllVendors();
  return buildVendorCsv(
    vendors.map((vendor) => ({
      ...vendor,
      ownerEmail: vendor.owner?.email ?? null,
    })),
  );
}

export async function exportVendorsPageCsvAction(
  input: unknown,
): Promise<string> {
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const safeInput = parseVendorListFilters(input);
  const sort = vendorSortAllowed(
    safeInput.sort,
    hasPermission(user.permissions, PERMISSIONS.ASSESSMENTS_VIEW),
  );
  const { vendors } = await listVendors({
    query: safeInput.query || undefined,
    tier: safeInput.tier || undefined,
    sort,
    pageSize: safeInput.pageSize,
    page: safeInput.page,
  });
  return buildVendorCsv(
    vendors.map((vendor) => ({
      ...vendor,
      ownerEmail: vendor.owner?.email ?? null,
    })),
  );
}

export type VendorsImportState =
  | { ok: true; message: string; count: number; errors: string[] }
  | { ok: false; error: string; count?: undefined; errors?: string[] }
  | undefined;

function buildVendorCsvInput({
  parsed,
  ownerId,
  existing,
  present,
}: {
  parsed: VendorCsvRow;
  ownerId: string;
  existing: Awaited<ReturnType<typeof getVendorAuditSnapshot>> | null;
  present: {
    externalId: boolean;
    contactName: boolean;
    tier: boolean;
    website: boolean;
    notes: boolean;
    serviceDescription: boolean;
    dataSensitivity: boolean;
    contractRenewalDate: boolean;
    contractValue: boolean;
    geographicRisk: boolean;
    tags: boolean;
    ownerEmail: boolean;
  };
}): VendorInput {
  const existingDate = existing?.contractRenewalDate
    ? existing.contractRenewalDate.toISOString().slice(0, 10)
    : "";
  return {
    name: parsed.name,
    externalId: present.externalId
      ? parsed.externalId || undefined
      : existing
        ? (existing.externalId ?? undefined)
        : parsed.externalId || undefined,
    contactName: present.contactName
      ? parsed.contactName
      : (existing?.contactName ?? parsed.contactName),
    contactEmail: parsed.contactEmail,
    tier: (present.tier
      ? parsed.tier
      : (existing?.tier ?? parsed.tier)) as VendorInput["tier"],
    website: present.website
      ? parsed.website
      : (existing?.website ?? parsed.website),
    notes: present.notes ? parsed.notes : (existing?.notes ?? parsed.notes),
    serviceDescription: present.serviceDescription
      ? parsed.serviceDescription
      : (existing?.serviceDescription ?? parsed.serviceDescription),
    dataSensitivity: (present.dataSensitivity
      ? parsed.dataSensitivity
      : (existing?.dataSensitivity ??
        parsed.dataSensitivity)) as VendorInput["dataSensitivity"],
    contractRenewalDate: present.contractRenewalDate
      ? parsed.contractRenewalDate
      : existing
        ? existingDate
        : parsed.contractRenewalDate,
    contractValue: (present.contractValue
      ? parsed.contractValue
      : (existing?.contractValue ??
        parsed.contractValue)) as VendorInput["contractValue"],
    geographicRisk: (present.geographicRisk
      ? parsed.geographicRisk
      : (existing?.geographicRisk ??
        parsed.geographicRisk)) as VendorInput["geographicRisk"],
    tags: present.tags
      ? parsed.tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
      : (existing?.tags ?? []),
    ownerId: present.ownerEmail ? ownerId : (existing?.ownerId ?? ""),
  };
}

export async function importVendorsAction(
  previousState: VendorsImportState,
  formData: FormData,
): Promise<VendorsImportState> {
  const actor = await requireAnyPermission([
    PERMISSIONS.VENDORS_CREATE,
    PERMISSIONS.VENDORS_EDIT,
  ]);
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

  const presentHeaders = new Set(Object.keys(rows[0] ?? {}));
  const hasHeader = (name: string) => presentHeaders.has(name);
  const present = {
    externalId: hasHeader("externalid"),
    contactName: hasHeader("contactname"),
    tier: hasHeader("tier"),
    website: hasHeader("website"),
    notes: hasHeader("notes"),
    serviceDescription: hasHeader("servicedescription"),
    dataSensitivity: hasHeader("datasensitivity"),
    contractRenewalDate: hasHeader("contractrenewaldate"),
    contractValue: hasHeader("contractvalue"),
    geographicRisk: hasHeader("geographicrisk"),
    tags: hasHeader("tags"),
    ownerEmail: hasHeader("owneremail"),
  };

  const parsedRows: { rowNumber: number; id: string; data: VendorCsvRow }[] =
    [];
  const rowErrors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    const rowNumber = i + 2;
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
      ownerEmail: raw.owneremail ?? raw.ownerEmail ?? "",
    });

    if (parsed.success) {
      parsedRows.push({ rowNumber, id: parsed.data.id, data: parsed.data });
    } else {
      const issue = parsed.error.issues[0];
      const field = String(issue?.path[0] ?? "");
      let rowMessage: string;
      if (field === "name") {
        rowMessage = translations("errors.rowNameRequired", { row: rowNumber });
      } else if (field === "contactEmail") {
        rowMessage =
          issue?.code === "too_small"
            ? translations("errors.rowContactEmailRequired", { row: rowNumber })
            : translations("errors.rowInvalidField", {
                row: rowNumber,
                field: "contactEmail",
              });
      } else if (field) {
        rowMessage = translations("errors.rowInvalidField", {
          row: rowNumber,
          field,
        });
      } else {
        rowMessage = translations("errors.rowInvalid", { row: rowNumber });
      }
      rowErrors.push(rowMessage);
    }
  }

  const ownerEmails = [
    ...new Set(
      parsedRows
        .map((row) => row.data.ownerEmail.trim().toLowerCase())
        .filter((email) => email.length > 0),
    ),
  ];
  const ownerUsers = await findAssignableUsersByEmails(ownerEmails);
  const ownerIdByEmail = new Map(
    ownerUsers.map((user) => [user.email.toLowerCase(), user.id]),
  );

  const vendorRows: {
    id: string;
    data: VendorCsvRow;
    ownerId: string;
  }[] = [];
  for (const row of parsedRows) {
    const email = row.data.ownerEmail.trim();
    let ownerId = "";
    if (email && present.ownerEmail) {
      const resolved = ownerIdByEmail.get(email.toLowerCase());
      if (!resolved) {
        rowErrors.push(
          translations("errors.rowOwnerNotFound", {
            row: row.rowNumber,
            email,
          }),
        );
        continue;
      }
      ownerId = resolved;
    }
    vendorRows.push({ id: row.id, data: row.data, ownerId });
  }

  if (vendorRows.length === 0) {
    return {
      ok: false,
      error: translations("errors.noValidVendors", {
        reason: rowErrors[0] ?? translations("errors.unknown"),
      }),
      errors: rowErrors,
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
        .map((row) => row.data.externalId)
        .filter((externalId): externalId is string => Boolean(externalId)),
    ),
  ];
  const [existingByIdRows, existingByExternalRows] =
    await findExistingVendorMatches(explicitIds, externalIdCandidates);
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
  const hasEdit = hasPermission(actor.permissions, PERMISSIONS.VENDORS_EDIT);
  if (touchesExistingVendors && !hasEdit) {
    return {
      ok: false,
      error: translations("errors.updateRequiresEdit"),
    };
  }
  const hasCreate = hasPermission(
    actor.permissions,
    PERMISSIONS.VENDORS_CREATE,
  );
  const createsVendors = vendorRows.some((row) => {
    const matchesExisting =
      Boolean(row.id && vendorsById.has(row.id)) ||
      Boolean(
        row.data.externalId && vendorIdsByExternalId.has(row.data.externalId),
      );
    return !matchesExisting;
  });
  if (createsVendors && !hasCreate) {
    return {
      ok: false,
      error: translations("errors.createRequiresCreate"),
    };
  }

  let createdCount = 0;
  let updatedCount = 0;
  const user = await getCurrentUser();
  const auditWrites: Promise<void>[] = [];

  for (const { id, data, ownerId } of vendorRows) {
    try {
      const existingId =
        id && vendorsById.has(id)
          ? id
          : data.externalId
            ? vendorIdsByExternalId.get(data.externalId)
            : undefined;
      if (existingId) {
        const before = await getVendorAuditSnapshot(existingId);
        const input = buildVendorCsvInput({
          parsed: data,
          ownerId,
          existing: before,
          present,
        });
        await updateVendor(existingId, input);
        if (user) {
          const beforeValues = (before ?? {}) as unknown as Record<
            string,
            unknown
          >;
          const afterValues = input as unknown as Record<string, unknown>;
          const changes = before
            ? changedAuditFields(beforeValues, afterValues, VENDOR_AUDIT_FIELDS)
            : [...VENDOR_AUDIT_FIELDS];
          const meta = auditChangesMeta(
            changes,
            auditChangeValues(beforeValues, afterValues, changes),
          );
          auditWrites.push(
            logAuditBestEffort(
              user.id,
              AUDIT_ACTIONS.UPDATE_VENDOR,
              "Vendor",
              existingId,
              meta ?? undefined,
            ),
          );
        }
        updatedCount++;
        continue;
      }
      const input = buildVendorCsvInput({
        parsed: data,
        ownerId,
        existing: null,
        present,
      });
      const vendor = await createVendor(input);
      if (user) {
        auditWrites.push(
          logAuditBestEffort(
            user.id,
            AUDIT_ACTIONS.IMPORT_VENDOR,
            "Vendor",
            vendor.id,
          ),
        );
      }
      createdCount++;
    } catch (error: unknown) {
      if (isDuplicateExternalId(error)) {
        rowErrors.push(
          translations("errors.duplicateExternalId", { name: data.name }),
        );
      } else {
        console.error(
          `[vendors] import failed for ${data.name}:`,
          error instanceof Error ? error.message : String(error),
        );
        rowErrors.push(
          translations("errors.rowFailed", {
            name: data.name,
            reason: translations("errors.unknown"),
          }),
        );
      }
    }
  }
  await Promise.allSettled(auditWrites);

  if (createdCount + updatedCount === 0) {
    return {
      ok: false,
      error: translations("errors.noValidVendors", {
        reason: rowErrors[0] ?? translations("errors.unknown"),
      }),
      errors: rowErrors,
    };
  }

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
    errors: rowErrors,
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
  const vendor = await getVendorName(vendorId);
  if (!vendor) {
    return { ok: false, message: translations("invalidInput") };
  }

  const extension = getUploadExtension(file.name);
  if (
    !ALLOWED_ATTACHMENT_EXTS.includes(extension) ||
    isDangerousUploadMime(file.type)
  ) {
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
  const normalizedFileName = normalizeUploadFileName(file.name);
  const storageKey = toManagedStorageKey(
    `attachment-${randomBytes(12).toString("hex")}.${extension}`,
  );

  try {
    await storage.save(storageKey, buffer);
  } catch (error: unknown) {
    console.error(
      "Failed to store vendor attachment:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, message: translations("invalidInput") };
  }

  try {
    await createVendorAttachmentWithLock({
      vendorId,
      fileName: normalizedFileName,
      storageKey,
      mimeType: mimeTypeForExtension(extension),
      sizeBytes: file.size,
    });
  } catch (error: unknown) {
    await storage.delete(storageKey).catch(() => undefined);
    console.error(
      "Failed to save vendor attachment:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, message: translations("invalidInput") };
  }

  if (user) {
    try {
      await logAuditBestEffort(
        user.id,
        AUDIT_ACTIONS.UPDATE_VENDOR,
        "Vendor",
        vendorId,
        {
          changes: ["attachment"],
          fileName: normalizedFileName,
        },
      );
    } catch (error: unknown) {
      console.error(
        "Failed to audit vendor attachment:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  revalidatePath(`/vendors/${vendorId}`);
  revalidatePath(`/vendors/${vendorId}/edit`);
  return { ok: true, message: translations("fileUploaded") };
}

export async function removeVendorAttachmentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.VENDORS_EDIT);

  const attachmentId = getField(formData, "attachmentId");
  const vendorId = getField(formData, "vendorId");
  if (!attachmentId || !vendorId) return;

  const attachment = await getAttachment(attachmentId);
  if (
    !attachment ||
    attachment.entityType !== "Vendor" ||
    attachment.entityId !== vendorId
  ) {
    return;
  }

  if (!(await deleteAttachment(attachmentId))) return;
  try {
    await storage.delete(attachment.storageKey);
  } catch (error: unknown) {
    console.error(
      "Failed to delete vendor attachment storage:",
      error instanceof Error ? error.message : String(error),
    );
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.UPDATE_VENDOR,
      "Vendor",
      vendorId,
      {
        changes: ["attachment"],
        fileName: attachment.fileName,
      },
    );
  }
  revalidatePath(`/vendors/${vendorId}`);
  revalidatePath(`/vendors/${vendorId}/edit`);
}
async function handleGeneralAttachment(
  data: { displayName: string; notes?: string },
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
  const normalizedFileName = normalizeUploadFileName(evidence.fileName);

  await createVendorAttachmentWithLock({
    vendorId,
    fileName: normalizedFileName,
    storageKey: newKey,
    mimeType: mimeTypeForExtension(getUploadExtension(evidence.fileName)),
    sizeBytes: evidence.sizeBytes,
    displayName: data.displayName || normalizedFileName,
    ...(data.notes !== undefined ? { notes: data.notes } : {}),
  });

  if (user) {
    try {
      await logAuditBestEffort(
        user.id,
        AUDIT_ACTIONS.UPDATE_VENDOR,
        "Vendor",
        vendorId,
        {
          note: "Attached evidence to vendor",
          evidenceId,
        },
      );
    } catch (error) {
      console.error(
        "Failed to write audit log for vendor evidence attachment:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  return { ok: true, message } as const;
}

type CertificationAttachmentMessages = {
  nameRequired: string;
  expiryRequired: string;
  invalidExpiry: string;
  invalidInput: string;
  added: (name: string) => string;
};

type PreparedCertificationAttachment = {
  name: string;
  issuer?: string;
  expiresDate: Date;
  notes?: string;
  displayName: string;
  frameworkName?: string;
};

function parseCertificationAttachmentForm(
  formData: FormData,
  messages: CertificationAttachmentMessages,
):
  | { ok: true; data: PreparedCertificationAttachment }
  | { ok: false; message: string } {
  const expiresDate = getField(formData, "expiresDate");
  const parsed = certificationSchema.safeParse({
    name: getField(formData, "name"),
    issuer: getField(formData, "issuer"),
    expiresDate,
    notes: getField(formData, "notes"),
    frameworkName: getField(formData, "frameworkName"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue?.path[0] === "name") {
      return {
        ok: false,
        message: getField(formData, "name").trim()
          ? messages.invalidInput
          : messages.nameRequired,
      };
    }
    if (issue?.path[0] === "expiresDate") {
      return {
        ok: false,
        message: expiresDate.trim()
          ? messages.invalidExpiry
          : messages.expiryRequired,
      };
    }
    return { ok: false, message: messages.invalidInput };
  }
  const displayName = attachmentDisplayNameSchema.safeParse(
    getField(formData, "displayName"),
  );
  if (!displayName.success) {
    return { ok: false, message: messages.invalidInput };
  }
  return {
    ok: true,
    data: {
      name: parsed.data.name,
      issuer: parsed.data.issuer || undefined,
      expiresDate: new Date(parsed.data.expiresDate),
      notes: parsed.data.notes || undefined,
      displayName: displayName.data,
      frameworkName: parsed.data.frameworkName || undefined,
    },
  };
}

async function handleCertificationAttachment(
  vendorId: string,
  evidence: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    assessmentId: string;
  },
  newKey: string,
  user: { id: string } | null,
  data: PreparedCertificationAttachment,
  messages: CertificationAttachmentMessages,
) {
  const normalizedFileName = normalizeUploadFileName(evidence.fileName);
  const certification = await createCertificationWithAttachmentAndLock({
    vendorId,
    data: {
      name: data.name,
      ...(data.issuer !== undefined ? { issuer: data.issuer } : {}),
      expiresDate: data.expiresDate,
      ...(data.notes !== undefined ? { notes: data.notes } : {}),
      ...(data.frameworkName !== undefined
        ? { frameworkName: data.frameworkName }
        : {}),
    },
    attachment: {
      fileName: normalizedFileName,
      storageKey: newKey,
      mimeType: mimeTypeForExtension(getUploadExtension(evidence.fileName)),
      sizeBytes: evidence.sizeBytes,
      displayName: data.displayName || normalizedFileName,
    },
  });

  if (user) {
    try {
      await logAuditBestEffort(
        user.id,
        AUDIT_ACTIONS.UPDATE_VENDOR,
        "Vendor",
        vendorId,
        {
          note: "Created certification with attached evidence",
          certificationId: certification.id,
        },
      );
    } catch (error) {
      console.error(
        "Failed to write audit log for certification evidence attachment:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  return {
    ok: true,
    message: messages.added(data.name),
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

  const evidence = await getEvidenceWithAssessmentVendor(evidenceId);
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
  if (evidence.sizeBytes > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      message: translations("fileTooLarge", {
        max: MAX_ATTACHMENT_BYTES / (1024 * 1024),
      }),
    };
  }
  const certificationMessages: CertificationAttachmentMessages = {
    nameRequired: certificationTranslations("errors.nameRequired"),
    expiryRequired: certificationTranslations("errors.expiryRequired"),
    invalidExpiry: certificationTranslations("errors.invalidExpiry"),
    invalidInput: certificationTranslations("errors.invalidInput"),
    added: (name) => certificationTranslations("errors.added", { name }),
  };
  let certificationData: PreparedCertificationAttachment | undefined;
  let generalAttachmentData:
    { displayName: string; notes?: string } | undefined;
  if (attachType === "general") {
    const displayName = attachmentDisplayNameSchema.safeParse(
      getField(formData, "displayName"),
    );
    const notes = attachmentNotesSchema.safeParse(getField(formData, "notes"));
    if (!displayName.success || !notes.success) {
      return { ok: false, message: translations("invalidInput") };
    }
    generalAttachmentData = {
      displayName: displayName.data,
      ...(notes.data ? { notes: notes.data } : {}),
    };
  } else {
    const prepared = parseCertificationAttachmentForm(
      formData,
      certificationMessages,
    );
    if (!prepared.ok) {
      return { ok: false, message: prepared.message };
    }
    certificationData = prepared.data;
  }

  const rawExtension = getUploadExtension(evidence.fileName);
  if (!ALLOWED_ATTACHMENT_EXTS.includes(rawExtension)) {
    return { ok: false, message: translations("invalidInput") };
  }
  const ext = rawExtension;
  let file: Buffer;
  try {
    file = await storage.read(evidence.storageKey);
  } catch (error) {
    console.error(
      "Failed to read evidence file for attachment:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, message: translations("invalidInput") };
  }
  if (file.length > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      message: translations("fileTooLarge", {
        max: MAX_ATTACHMENT_BYTES / (1024 * 1024),
      }),
    };
  }
  const attachmentEvidence = { ...evidence, sizeBytes: file.length };
  const newKey = toManagedStorageKey(
    `attachment-${randomBytes(12).toString("hex")}.${ext}`,
  );

  try {
    await storage.save(newKey, file);
  } catch (error) {
    console.error(
      "Failed to copy evidence into storage:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, message: translations("invalidInput") };
  }
  try {
    if (attachType === "general") {
      return await handleGeneralAttachment(
        generalAttachmentData!,
        vendorId,
        evidenceId,
        attachmentEvidence,
        newKey,
        user,
        translations("fileAttached"),
      );
    }
    return await handleCertificationAttachment(
      vendorId,
      attachmentEvidence,
      newKey,
      user,
      certificationData!,
      certificationMessages,
    );
  } catch (error) {
    await storage.delete(newKey).catch(() => undefined);
    console.error(
      "Failed to attach evidence:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, message: translations("invalidInput") };
  }
}
