"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { type z } from "zod";

import { requirePermission, getCurrentUser } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import { auditChangesMeta, changedAuditFields } from "@/lib/audit-changes";
import {
  getTrustCenterSettings,
  updateTrustCenterSettings,
} from "@/lib/settings";
import {
  trustCenterSettingsSchema,
  type TrustCenterSettings,
} from "@/lib/settings/schema";
import {
  createTrustBadge,
  createTrustDocumentWithFile,
  createTrustSection,
  createTrustSubprocessor,
  deleteTrustBadge,
  deleteTrustDocument,
  deleteTrustSection,
  deleteTrustSubprocessor,
  getTrustBadge,
  getTrustDocument,
  getTrustSection,
  getTrustSubprocessor,
  moveTrustBadge,
  moveTrustDocument,
  moveTrustSection,
  moveTrustSubprocessor,
  updateTrustBadge,
  updateTrustDocument,
  updateTrustDocumentWithFile,
  updateTrustSection,
  updateTrustSubprocessor,
} from "@/lib/db/trust-center";
import {
  MAX_TRUST_CENTER_IMAGE_BYTES,
  TRUST_CENTER_IMAGE_EXTS,
  trustCenterBadgeSchema,
  trustCenterDocumentSchema,
  trustCenterSectionSchema,
  trustCenterSubprocessorSchema,
} from "@/lib/schemas/trust-center";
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
import { fetchPinnedHttps, resolvePublicHttpsTarget } from "@/lib/public-fetch";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import { getField } from "@/lib/utils";
import { isPrismaNotFoundOrReferenceError } from "@/lib/prisma-errors";
import { trustCenterDateToInput } from "@/lib/trust-center-form";

export type TrustCenterActionState =
  | {
      ok: boolean;
      message: string;
      field?: string;
      savedTrustCenterSettings?: TrustCenterSettings;
    }
  | undefined;

export async function saveTrustCenterSettings(
  _previousState: TrustCenterActionState,
  formData: FormData,
): Promise<TrustCenterActionState> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const translations = await getTranslations("Admin.trustCenter");

  const parsed = trustCenterSettingsSchema.safeParse({
    enabled: formData.get("enabled") !== null,
    intro: (formData.get("intro") as string) ?? "",
    contactEmail: (formData.get("contactEmail") as string) ?? "",
    includeInInvites: formData.get("includeInInvites") !== null,
    pageLoadsPerMin: (formData.get("pageLoadsPerMin") as string) || "30",
    downloadsPerMin: (formData.get("downloadsPerMin") as string) || "30",
  });
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const field = firstIssue?.path[0];
    if (firstIssue?.path.includes("contactEmail")) {
      return {
        ok: false,
        message: translations("errors.invalidEmail"),
        field: "contactEmail",
      };
    }
    return {
      ok: false,
      message: translations("errors.invalidInput"),
      field: typeof field === "string" ? field : undefined,
    };
  }

  const before = await getTrustCenterSettings();
  await updateTrustCenterSettings(parsed.data);
  const user = await getCurrentUser();
  if (user) {
    const changes = changedAuditFields(
      before as Record<string, unknown>,
      parsed.data as Record<string, unknown>,
      Object.keys(parsed.data),
    );
    if (changes.length > 0) {
      await logAuditBestEffort(
        user.id,
        AUDIT_ACTIONS.UPDATE_SETTINGS,
        "Setting",
        "trustcenter",
        auditChangesMeta(changes),
      );
    }
  }

  return {
    ok: true,
    message: translations("success"),
    savedTrustCenterSettings: parsed.data,
  };
}

class TrustCenterValidationError extends Error {
  field?: string;

  constructor(message: string, field?: string) {
    super(message);
    this.name = "TrustCenterValidationError";
    this.field = field;
  }
}

function refreshTrustPaths(): void {
  // The public page reads published rows on every request; the manager page
  // renders the same lists. Save actions consumed by useActionState must NOT
  // call this — revalidatePath inside them aborts the action response
  // streaming on some Node versions (toasts never appear); useActionFeedback
  // refreshes via router.refresh() instead, and /trust is force-dynamic.
  revalidatePath("/trust-center");
  revalidatePath("/trust");
}

// Generic form -> zod bridge: text fields pass through, checkboxes are
// absent when unchecked so they must be materialised explicitly.
type TrustCenterErrorKey =
  | "errors.invalidInput"
  | "errors.titleRequired"
  | "errors.titleTooLong"
  | "errors.nameRequired"
  | "errors.nameTooLong"
  | "errors.invalidUrl"
  | "errors.invalidDate"
  | "errors.sectionTooLong";

function parseForm<T>(
  schema: z.ZodType<T>,
  formData: FormData,
  boolFields: string[],
  translate: (key: TrustCenterErrorKey) => string,
): { ok: true; data: T } | { ok: false; message: string; field?: string } {
  const raw: Record<string, unknown> = {};
  for (const [key, value] of formData.entries()) {
    if (value instanceof File) continue;
    raw[key] = value;
  }
  for (const field of boolFields) {
    raw[field] = formData.get(field) !== null;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = String(issue?.path[0] ?? "");
    let messageKey: TrustCenterErrorKey = "errors.invalidInput";
    if (path === "title") {
      messageKey =
        issue?.code === "too_big"
          ? "errors.titleTooLong"
          : "errors.titleRequired";
    } else if (path === "name") {
      messageKey =
        issue?.code === "too_big"
          ? "errors.nameTooLong"
          : "errors.nameRequired";
    } else if (path === "externalUrl" || path === "websiteUrl") {
      messageKey = "errors.invalidUrl";
    } else if (path === "issuedDate" || path === "expiresDate") {
      messageKey = "errors.invalidDate";
    } else if (path === "body") messageKey = "errors.sectionTooLong";
    return {
      ok: false,
      message: translate(messageKey),
      field: path || undefined,
    };
  }
  return { ok: true, data: parsed.data };
}

async function recordAudit(
  entityId: string,
  entityName?: string,
  action: string = AUDIT_ACTIONS.UPDATE_TRUST_CENTER,
): Promise<void> {
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
      user.id,
      action,
      "TrustCenter",
      entityId,
      undefined,
      entityName,
    );
  }
}

async function recordAuditBestEffort(
  entityId: string,
  entityName?: string,
  action: string = AUDIT_ACTIONS.UPDATE_TRUST_CENTER,
): Promise<void> {
  try {
    await recordAudit(entityId, entityName, action);
  } catch (error: unknown) {
    console.error(
      "Failed to record trust center audit log:",
      error instanceof Error ? error.message : String(error),
    );
  }
}

// Shared raster-image validation for badge and subprocessor images.
type TrustCenterImageMessages = {
  imageType: string;
  imageInvalid: string;
  imageTooLarge: string;
  fileType: string;
  imageFetchFailed: string;
  imageContent: string;
  invalidUrl: string;
  saveFailed: string;
};

async function validateImageBuffer(
  buffer: Buffer,
  ext: string,
  messages: TrustCenterImageMessages,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!TRUST_CENTER_IMAGE_EXTS.includes(ext)) {
    return { ok: false, message: messages.imageType };
  }
  if (!validateMagicBytes(ext, buffer)) {
    return { ok: false, message: messages.imageInvalid };
  }
  return { ok: true };
}

async function saveBadgeImage(
  file: File | null,
  keyPrefix: string,
  messages: TrustCenterImageMessages,
): Promise<{ ok: true; imageKey: string } | { ok: false; message: string }> {
  if (!file || !(file instanceof File) || file.size === 0) {
    return { ok: true, imageKey: "" };
  }

  const ext = getUploadExtension(file.name);
  if (!["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) {
    return { ok: false, message: messages.imageType };
  }
  if (file.size > MAX_TRUST_CENTER_IMAGE_BYTES) {
    return { ok: false, message: messages.imageTooLarge };
  }
  if (isDangerousUploadMime(file.type)) {
    return { ok: false, message: messages.fileType };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const validation = await validateImageBuffer(buffer, ext, messages);
  if (!validation.ok) return validation;

  const imageKey = toManagedStorageKey(
    `${keyPrefix}-${randomBytes(12).toString("hex")}.${ext}`,
  );
  try {
    await storage.save(imageKey, buffer);
  } catch (error: unknown) {
    console.error(
      "Failed to store trust center image:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, message: messages.saveFailed };
  }
  return { ok: true, imageKey };
}

// Fetches an admin-provided image URL server-side and stores it like an
// upload. This keeps the strict CSP intact (no external image hosts are
// rendered directly) and gates the fetch through the same public-HTTPS
// guard the webhook feature uses, so the URL cannot pivot into the
// internal network. Content is validated by magic bytes exactly like an
// upload, and stored under the given key prefix.
async function fetchAndStoreRemoteImage(
  rawUrl: string,
  prefix: string,
  messages: TrustCenterImageMessages,
): Promise<{ ok: true; imageKey: string } | { ok: false; message: string }> {
  const target = await resolvePublicHttpsTarget(rawUrl);
  if (!target.ok) return { ok: false, message: messages.invalidUrl };

  let result: Awaited<ReturnType<typeof fetchPinnedHttps>>;
  try {
    result = await fetchPinnedHttps(target, {
      maxBytes: MAX_TRUST_CENTER_IMAGE_BYTES,
      timeoutMs: 10_000,
    });
  } catch (error: unknown) {
    console.error(
      "Failed to fetch trust center remote image:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, message: messages.imageFetchFailed };
  }
  if (!result.ok) {
    return {
      ok: false,
      message:
        result.reason === "tooLarge"
          ? messages.imageTooLarge
          : messages.imageFetchFailed,
    };
  }
  if (result.status < 200 || result.status >= 300) {
    return { ok: false, message: messages.imageFetchFailed };
  }
  const declaredLength = Number(result.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_TRUST_CENTER_IMAGE_BYTES) {
    return { ok: false, message: messages.imageTooLarge };
  }
  const buffer = result.body;

  // Derive the extension from the response content type (URLs may omit
  // one); refuse anything outside the raster allowlist.
  const contentType = (result.headers.get("content-type") ?? "")
    .split(";")[0]!
    .trim()
    .toLowerCase();
  const extByMime: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
  };
  const ext = extByMime[contentType] ?? "";
  if (!ext) {
    return { ok: false, message: messages.imageContent };
  }
  const validation = await validateImageBuffer(buffer, ext, messages);
  if (!validation.ok) return validation;

  const imageKey = toManagedStorageKey(
    `${prefix}-${randomBytes(12).toString("hex")}.${ext}`,
  );
  try {
    await storage.save(imageKey, buffer);
  } catch (error: unknown) {
    console.error(
      "Failed to store fetched trust center image:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, message: messages.saveFailed };
  }
  return { ok: true, imageKey };
}

// --- badges ---

export async function saveTrustBadgeAction(
  _previousState: TrustCenterActionState,
  formData: FormData,
): Promise<TrustCenterActionState> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const translations = await getTranslations("TrustCenterManager");
  const imageMessages = {
    imageType: translations("errors.imageType"),
    imageInvalid: translations("errors.imageInvalid"),
    imageTooLarge: translations("errors.imageTooLarge", {
      max: MAX_TRUST_CENTER_IMAGE_BYTES / (1024 * 1024),
    }),
    fileType: translations("errors.fileType"),
    imageFetchFailed: translations("errors.imageFetchFailed"),
    imageContent: translations("errors.imageContent"),
    invalidUrl: translations("errors.invalidUrl"),
    saveFailed: translations("errors.saveFailed"),
  };

  const parsed = parseForm(
    trustCenterBadgeSchema,
    formData,
    ["published"],
    translations,
  );
  if (!parsed.ok) {
    return { ok: false, message: parsed.message, field: parsed.field };
  }

  const id = getField(formData, "id");
  const existingBadge = id ? await getTrustBadge(id) : null;
  if (id && !existingBadge) {
    return {
      ok: false,
      message: translations("errors.badgeNotFound"),
    };
  }

  const imageFile = formData.get("imageFile");
  const image =
    imageFile instanceof File && imageFile.size > 0
      ? await saveBadgeImage(imageFile, "trust-badge", imageMessages)
      : { ok: true as const, imageKey: "" };

  if (!image.ok) {
    return { ok: false, message: image.message, field: "imageFile" };
  }

  const removeImageRequested = formData.get("removeImage") !== null;
  const shouldRemoveImage =
    Boolean(existingBadge?.imageKey) && removeImageRequested && !image.imageKey;

  let entityId = id;
  try {
    if (id && existingBadge) {
      await updateTrustBadge(
        id,
        {
          ...parsed.data,
          issuedDate: formData.has("issuedDate")
            ? parsed.data.issuedDate
            : trustCenterDateToInput(existingBadge.issuedDate),
          expiresDate: formData.has("expiresDate")
            ? parsed.data.expiresDate
            : trustCenterDateToInput(existingBadge.expiresDate),
        },
        image.imageKey
          ? { imageKey: image.imageKey }
          : shouldRemoveImage
            ? { imageKey: "" }
            : undefined,
      );
    } else {
      const badge = await createTrustBadge(
        parsed.data,
        image.imageKey ? { imageKey: image.imageKey } : undefined,
      );
      entityId = badge.id;
    }
  } catch {
    if (image.imageKey) {
      await storage.delete(image.imageKey).catch(() => {
        // Best-effort.
      });
    }
    return {
      ok: false,
      message: translations("errors.saveFailed"),
    };
  }

  if (
    existingBadge?.imageKey &&
    existingBadge.imageKey !== image.imageKey &&
    (Boolean(image.imageKey) || shouldRemoveImage)
  ) {
    await storage.delete(existingBadge.imageKey).catch(() => {
      // Best-effort; the orphan sweep is the backstop.
    });
  }
  await recordAuditBestEffort(entityId);

  // useActionState-consumed save: no revalidatePath (Node streaming bug +
  // toast race) — useActionFeedback refreshes the manager lists instead.
  return { ok: true, message: translations("errors.badgeSaved") };
}

export async function deleteTrustBadgeAction(
  formData: FormData,
): Promise<void> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const id = getField(formData, "id");
  if (!id) return;
  const badge = await getTrustBadge(id);
  if (!badge) return;
  try {
    await deleteTrustBadge(id);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  await recordAuditBestEffort(
    id,
    badge.title,
    AUDIT_ACTIONS.DELETE_TRUST_CENTER,
  );
  refreshTrustPaths();
}

export async function moveTrustBadgeAction(formData: FormData): Promise<void> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const id = getField(formData, "id");
  const direction = getField(formData, "direction");
  if (!id || (direction !== "up" && direction !== "down")) return;
  let moved = false;
  try {
    moved = await moveTrustBadge(id, direction);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  if (!moved) return;
  await recordAuditBestEffort(id, undefined, AUDIT_ACTIONS.MOVE_TRUST_CENTER);
  refreshTrustPaths();
}

// --- documents ---

export async function saveTrustDocumentAction(
  _previousState: TrustCenterActionState,
  formData: FormData,
): Promise<TrustCenterActionState> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const translations = await getTranslations("TrustCenterManager");
  const documentMessages = {
    fileType: translations("errors.fileType"),
    fileTooLarge: translations("errors.fileTooLarge", {
      max: MAX_ATTACHMENT_BYTES / (1024 * 1024),
    }),
    fileInvalid: translations("errors.fileInvalid"),
  };

  const parsed = parseForm(
    trustCenterDocumentSchema,
    formData,
    ["published"],
    translations,
  );
  if (!parsed.ok) {
    return { ok: false, message: parsed.message, field: parsed.field };
  }

  const id = getField(formData, "id");
  const file = formData.get("file");
  const uploadedFile = file instanceof File && file.size > 0 ? file : null;

  if (!id && !uploadedFile) {
    return {
      ok: false,
      message: translations("errors.documentFileRequired"),
      field: "file",
    };
  }
  if (id) {
    const existing = await getTrustDocument(id);
    if (!existing) {
      return {
        ok: false,
        message: translations("errors.saveFailed"),
      };
    }
  }

  let entityId = id;
  let savedFileKey: string | null = null;
  try {
    const prepared = uploadedFile
      ? await prepareTrustDocumentFile(uploadedFile, documentMessages)
      : null;
    if (prepared) {
      await storage.save(prepared.storageKey, prepared.buffer);
      savedFileKey = prepared.storageKey;
    }
    const preparedFile = prepared
      ? {
          fileName: prepared.fileName,
          storageKey: prepared.storageKey,
          mimeType: prepared.mimeType,
          sizeBytes: prepared.sizeBytes,
        }
      : null;

    if (id) {
      if (preparedFile) {
        await updateTrustDocumentWithFile(id, parsed.data, preparedFile);
      } else {
        await updateTrustDocument(id, parsed.data);
      }
    } else {
      if (!preparedFile) {
        return {
          ok: false,
          message: translations("errors.documentFileRequired"),
          field: "file",
        };
      }
      const document = await createTrustDocumentWithFile(
        parsed.data,
        preparedFile,
      );
      entityId = document.id;
    }
    savedFileKey = null;
  } catch (error: unknown) {
    if (savedFileKey) {
      await storage.delete(savedFileKey).catch(() => {
        // Best-effort rollback.
      });
    }
    return {
      ok: false,
      message:
        error instanceof TrustCenterValidationError
          ? error.message
          : translations("errors.saveFailed"),
      field:
        error instanceof TrustCenterValidationError ? error.field : undefined,
    };
  }
  await recordAuditBestEffort(entityId);

  // useActionState-consumed save: no revalidatePath (Node streaming bug +
  // toast race) — useActionFeedback refreshes the manager lists instead.
  return { ok: true, message: translations("errors.documentSaved") };
}

// Validates then prepares a document file with the shared upload rules:
// extension allowlist, size cap, magic bytes. Pure validation + buffer read
// so callers can reject before creating any records.
type TrustCenterDocumentMessages = {
  fileType: string;
  fileTooLarge: string;
  fileInvalid: string;
};

async function prepareTrustDocumentFile(
  file: File,
  messages: TrustCenterDocumentMessages,
): Promise<{
  fileName: string;
  buffer: Buffer;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
}> {
  const ext = getUploadExtension(file.name);
  if (!ALLOWED_ATTACHMENT_EXTS.includes(ext)) {
    throw new TrustCenterValidationError(messages.fileType, "file");
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new TrustCenterValidationError(messages.fileTooLarge, "file");
  }
  if (isDangerousUploadMime(file.type)) {
    throw new TrustCenterValidationError(messages.fileType, "file");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!validateMagicBytes(ext, buffer)) {
    throw new TrustCenterValidationError(messages.fileInvalid, "file");
  }

  return {
    fileName: normalizeUploadFileName(file.name),
    buffer,
    storageKey: toManagedStorageKey(
      `attachment-${randomBytes(12).toString("hex")}.${ext}`,
    ),
    mimeType: mimeTypeForExtension(ext),
    sizeBytes: file.size,
  };
}

export async function deleteTrustDocumentAction(
  formData: FormData,
): Promise<void> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const id = getField(formData, "id");
  if (!id) return;
  const document = await getTrustDocument(id);
  if (!document) return;
  try {
    await deleteTrustDocument(id);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  await recordAuditBestEffort(
    id,
    document.title,
    AUDIT_ACTIONS.DELETE_TRUST_CENTER,
  );
  refreshTrustPaths();
}

export async function moveTrustDocumentAction(
  formData: FormData,
): Promise<void> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const id = getField(formData, "id");
  const direction = getField(formData, "direction");
  if (!id || (direction !== "up" && direction !== "down")) return;
  let moved = false;
  try {
    moved = await moveTrustDocument(id, direction);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  if (!moved) return;
  await recordAuditBestEffort(id, undefined, AUDIT_ACTIONS.MOVE_TRUST_CENTER);
  refreshTrustPaths();
}

// --- subprocessors ---

export async function saveTrustSubprocessorAction(
  _previousState: TrustCenterActionState,
  formData: FormData,
): Promise<TrustCenterActionState> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const translations = await getTranslations("TrustCenterManager");
  const imageMessages = {
    imageType: translations("errors.imageType"),
    imageInvalid: translations("errors.imageInvalid"),
    imageTooLarge: translations("errors.imageTooLarge", {
      max: MAX_TRUST_CENTER_IMAGE_BYTES / (1024 * 1024),
    }),
    fileType: translations("errors.fileType"),
    imageFetchFailed: translations("errors.imageFetchFailed"),
    imageContent: translations("errors.imageContent"),
    invalidUrl: translations("errors.invalidUrl"),
    saveFailed: translations("errors.saveFailed"),
  };

  const parsed = parseForm(
    trustCenterSubprocessorSchema,
    formData,
    ["published"],
    translations,
  );
  if (!parsed.ok) {
    return { ok: false, message: parsed.message, field: parsed.field };
  }

  const id = getField(formData, "id");
  const existing = id ? await getTrustSubprocessor(id) : null;
  if (id && !existing) {
    return {
      ok: false,
      message: translations("errors.saveFailed"),
    };
  }

  const logoFile = formData.get("logoFile");
  const logoUrl = getField(formData, "logoUrl").trim();

  // Resolve the logo: an uploaded file wins over a pasted URL; the URL is
  // fetched and stored server-side so the public page never renders
  // external hosts directly.
  let newLogoKey: string | undefined;
  if (logoFile instanceof File && logoFile.size > 0) {
    const image = await saveBadgeImage(
      logoFile,
      "trust-subprocessor",
      imageMessages,
    );
    if (!image.ok) {
      return { ok: false, message: image.message, field: "logoFile" };
    }
    if (image.imageKey) newLogoKey = image.imageKey;
  } else if (logoUrl) {
    const fetched = await fetchAndStoreRemoteImage(
      logoUrl,
      "trust-subprocessor",
      imageMessages,
    );
    if (!fetched.ok) {
      return { ok: false, message: fetched.message, field: "logoUrl" };
    }
    newLogoKey = fetched.imageKey;
  }

  const removeLogoRequested = formData.get("removeLogo") !== null;
  const shouldRemoveLogo =
    Boolean(existing?.logoKey) && removeLogoRequested && !newLogoKey;

  let subprocessorId = id;
  try {
    if (id) {
      await updateTrustSubprocessor(
        id,
        parsed.data,
        newLogoKey
          ? { logoKey: newLogoKey }
          : shouldRemoveLogo
            ? { logoKey: "" }
            : undefined,
      );
    } else {
      const created = await createTrustSubprocessor(
        parsed.data,
        newLogoKey ? { logoKey: newLogoKey } : undefined,
      );
      subprocessorId = created.id;
    }
  } catch {
    if (newLogoKey) {
      await storage.delete(newLogoKey).catch(() => {
        // Best-effort.
      });
    }
    return {
      ok: false,
      message: translations("errors.saveFailed"),
    };
  }

  if (
    existing?.logoKey &&
    (shouldRemoveLogo || (newLogoKey && existing.logoKey !== newLogoKey))
  ) {
    await storage.delete(existing.logoKey).catch(() => {
      // Best-effort; the orphan sweep is the backstop.
    });
  }
  await recordAuditBestEffort(subprocessorId);

  // useActionState-consumed save: no revalidatePath (Node streaming bug +
  // toast race) — useActionFeedback refreshes the manager lists instead.
  return { ok: true, message: translations("errors.subprocessorSaved") };
}

export async function deleteTrustSubprocessorAction(
  formData: FormData,
): Promise<void> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const id = getField(formData, "id");
  if (!id) return;
  const subprocessor = await getTrustSubprocessor(id);
  if (!subprocessor) return;
  try {
    await deleteTrustSubprocessor(id);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  await recordAuditBestEffort(
    id,
    subprocessor.name,
    AUDIT_ACTIONS.DELETE_TRUST_CENTER,
  );
  refreshTrustPaths();
}

export async function moveTrustSubprocessorAction(
  formData: FormData,
): Promise<void> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const id = getField(formData, "id");
  const direction = getField(formData, "direction");
  if (!id || (direction !== "up" && direction !== "down")) return;
  let moved = false;
  try {
    moved = await moveTrustSubprocessor(id, direction);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  if (!moved) return;
  await recordAuditBestEffort(id, undefined, AUDIT_ACTIONS.MOVE_TRUST_CENTER);
  refreshTrustPaths();
}

// --- sections ---

export async function saveTrustSectionAction(
  _previousState: TrustCenterActionState,
  formData: FormData,
): Promise<TrustCenterActionState> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const translations = await getTranslations("TrustCenterManager");

  const parsed = parseForm(
    trustCenterSectionSchema,
    formData,
    ["published"],
    translations,
  );
  if (!parsed.ok) {
    return { ok: false, message: parsed.message, field: parsed.field };
  }

  const id = getField(formData, "id");
  let entityId = id;
  try {
    if (id) {
      await updateTrustSection(id, parsed.data);
    } else {
      const created = await createTrustSection(parsed.data);
      entityId = created.id;
    }
  } catch {
    return {
      ok: false,
      message: translations("errors.saveFailed"),
    };
  }
  await recordAuditBestEffort(entityId);

  // useActionState-consumed save: no revalidatePath (Node streaming bug +
  // toast race) — useActionFeedback refreshes the manager lists instead.
  return { ok: true, message: translations("errors.sectionSaved") };
}

export async function deleteTrustSectionAction(
  formData: FormData,
): Promise<void> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const id = getField(formData, "id");
  if (!id) return;
  const section = await getTrustSection(id);
  if (!section) return;
  try {
    await deleteTrustSection(id);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  await recordAuditBestEffort(
    id,
    section.title,
    AUDIT_ACTIONS.DELETE_TRUST_CENTER,
  );
  refreshTrustPaths();
}

export async function moveTrustSectionAction(
  formData: FormData,
): Promise<void> {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const id = getField(formData, "id");
  const direction = getField(formData, "direction");
  if (!id || (direction !== "up" && direction !== "down")) return;
  let moved = false;
  try {
    moved = await moveTrustSection(id, direction);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  if (!moved) return;
  await recordAuditBestEffort(id, undefined, AUDIT_ACTIONS.MOVE_TRUST_CENTER);
  refreshTrustPaths();
}
