import { randomBytes } from "node:crypto";
import { getTranslations } from "next-intl/server";

import {
  appendPortalEvidence,
  getAssessmentQuestion,
  isPortalEditable,
} from "@/lib/db/assessments";
import { getClientIp } from "@/lib/client-ip";
import {
  MAX_EVIDENCE_FILES_PER_QUESTION,
  type PortalUploadResult,
} from "@/lib/portal";
import { authorizePortalAccess } from "@/lib/portal-access";
import { rateLimit } from "@/lib/rate-limit";
import { getAssessmentSettings, getFileSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import {
  getUploadExtension,
  normalizeUploadFileName,
} from "@/lib/upload-filename";
import {
  isDangerousUploadMime,
  mimeTypeForExtension,
  validateMagicBytes,
} from "@/lib/upload-validation";

type PortalUploadTranslations = Awaited<
  ReturnType<typeof getTranslations<"Portal.upload">>
>;

export type PortalUploadPreflight =
  | {
      ok: true;
      assessmentId: string;
      maxUploadMb: number;
      allowedExtensions: string[];
      translations: PortalUploadTranslations;
    }
  | {
      ok: false;
      status: number;
      result: PortalUploadResult;
    };

export async function preflightPortalUpload(
  token: string,
  requestHeaders: Headers,
): Promise<PortalUploadPreflight> {
  const translations = await getTranslations("Portal.upload");
  const { portalUploadsPerMin } = await getAssessmentSettings();
  if (!rateLimit("upload", getClientIp(requestHeaders), portalUploadsPerMin)) {
    return {
      ok: false,
      status: 429,
      result: { ok: false, error: translations("tooMany") },
    };
  }

  const access = await authorizePortalAccess(token);
  if (
    !access.ok ||
    !isPortalEditable(
      access.assessment.status,
      access.assessment.tokenExpiresAt,
    )
  ) {
    return {
      ok: false,
      status: 404,
      result: { ok: false, error: translations("linkInvalid") },
    };
  }

  const fileSettings = await getFileSettings();
  return {
    ok: true,
    assessmentId: access.assessment.id,
    maxUploadMb: fileSettings.maxUploadMb,
    allowedExtensions: fileSettings.allowedExtensions,
    translations,
  };
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

async function deleteRejectedEvidence(storageKey: string): Promise<void> {
  try {
    await storage.delete(storageKey);
  } catch (cleanupError: unknown) {
    console.error(
      "Failed to clean up rejected portal evidence:",
      cleanupError instanceof Error
        ? cleanupError.message
        : String(cleanupError),
    );
  }
}

export async function storePortalUpload(input: {
  token: string;
  assessmentId: string;
  assessmentQuestionId: string;
  file: FormDataEntryValue | null;
  maxUploadMb: number;
  allowedExtensions: readonly string[];
  translations: PortalUploadTranslations;
}): Promise<PortalUploadResult> {
  const { translations } = input;
  if (!input.file || !(input.file instanceof File) || input.file.size === 0) {
    return { ok: false, error: translations("noFile") };
  }

  const question = await getAssessmentQuestion(input.assessmentQuestionId);
  if (
    !question ||
    question.assessmentId !== input.assessmentId ||
    question.type !== "FILE_UPLOAD"
  ) {
    return { ok: false, error: translations("invalidQuestion") };
  }

  const maxBytes = input.maxUploadMb * 1024 * 1024;
  if (input.file.size > maxBytes) {
    return {
      ok: false,
      error: translations("tooLarge", { max: input.maxUploadMb }),
    };
  }
  const extension = getUploadExtension(input.file.name);
  if (!input.allowedExtensions.some((allowed) => allowed === extension)) {
    return {
      ok: false,
      error: translations("badType", { ext: extension }),
    };
  }
  if (isDangerousUploadMime(input.file.type)) {
    return { ok: false, error: translations("dangerousType") };
  }

  const buffer = Buffer.from(await input.file.arrayBuffer());
  if (!validateMagicBytes(extension, buffer)) {
    return {
      ok: false,
      error: translations("mismatch", { ext: extension }),
    };
  }
  const normalizedFileName = normalizeUploadFileName(input.file.name);

  const storageKey = toManagedStorageKey(
    `${input.assessmentId}/${randomBytes(8).toString("hex")}-${sanitizeFileName(normalizedFileName)}`,
  );
  try {
    await storage.save(storageKey, buffer);
  } catch (error: unknown) {
    console.error(
      "Failed to store portal evidence:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, error: translations("failed") };
  }

  let result: Awaited<ReturnType<typeof appendPortalEvidence>>;
  try {
    result = await appendPortalEvidence({
      token: input.token,
      assessmentQuestionId: input.assessmentQuestionId,
      fileName: normalizedFileName,
      storageKey,
      mimeType: mimeTypeForExtension(extension),
      sizeBytes: input.file.size,
    });
  } catch (error: unknown) {
    console.error(
      "Failed to record portal evidence:",
      error instanceof Error ? error.message : String(error),
    );
    await deleteRejectedEvidence(storageKey);
    return { ok: false, error: translations("failed") };
  }

  if (!result.ok) {
    await deleteRejectedEvidence(storageKey);
    if (result.reason === "tooMany") {
      return {
        ok: false,
        error: translations("tooManyFiles", {
          max: MAX_EVIDENCE_FILES_PER_QUESTION,
        }),
      };
    }
    if (result.reason === "notFound") {
      return { ok: false, error: translations("invalidQuestion") };
    }
    if (result.reason === "locked") {
      return { ok: false, error: translations("linkInvalid") };
    }
    return { ok: false, error: translations("failed") };
  }

  return {
    ok: true,
    evidence: result.evidence,
    fileNames: result.fileNames,
  };
}
