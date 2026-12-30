import { randomBytes } from "node:crypto";
import { createTranslator } from "next-intl";
import { getTranslations } from "next-intl/server";

import {
  appendPortalEvidence,
  getAssessmentQuestion,
  getAssessmentVisibilityContext,
  isPortalEditable,
} from "@/lib/db/assessments";
import { getClientIp } from "@/lib/client-ip";
import { LOCALE_COOKIE, type Locale } from "@/lib/i18n/config";
import { resolveLocale } from "@/lib/i18n/locale";
import { loadMessages, type Translate } from "@/lib/i18n/messages";
import {
  computeVisibleQuestionIds,
  MAX_EVIDENCE_FILES_PER_QUESTION,
  type PortalUploadResult,
} from "@/lib/portal";
import { authorizePortalAccess } from "@/lib/portal-access";
import {
  getCachedRateLimitConfig,
  rememberRateLimitConfig,
} from "@/lib/rate-limit-config";
import { rateLimitWithRetryAfter } from "@/lib/rate-limit";
import { getAssessmentSettings, getFileSettings } from "@/lib/settings";
import { DEFAULT_PORTAL_UPLOADS_PER_MIN } from "@/lib/settings/schema";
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

const UPLOAD_RATE_LIMIT_NAMESPACE = "upload";
const UPLOAD_PRE_AUTH_RATE_LIMIT_NAMESPACE = "upload-precheck";
const UPLOAD_ASSESSMENT_RATE_LIMIT_NAMESPACE = "upload-assessment";

type PortalUploadTranslations = Awaited<
  ReturnType<typeof getTranslations<"Portal.upload">>
>;

export type PortalUploadStoreResult =
  | Extract<PortalUploadResult, { ok: true }>
  | { ok: false; status: number; error: string };

function cookieLocaleFromHeader(cookieHeader: string | null): string | null {
  if (!cookieHeader) {
    return null;
  }
  for (const part of cookieHeader.split(";")) {
    const separatorIndex = part.indexOf("=");
    if (separatorIndex < 0) {
      continue;
    }
    if (part.slice(0, separatorIndex).trim() !== LOCALE_COOKIE) {
      continue;
    }
    const value = part.slice(separatorIndex + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

async function preAuthThrottleMessage(
  requestHeaders: Headers,
): Promise<string> {
  const locale: Locale = resolveLocale({
    cookieLocale: cookieLocaleFromHeader(requestHeaders.get("cookie")),
    organizationDefault: null,
    acceptLanguage: requestHeaders.get("accept-language"),
  });
  const messages = await loadMessages(locale);
  const translate = createTranslator({
    locale,
    messages,
    namespace: "Portal.upload",
  }) as unknown as Translate;
  return translate("tooMany");
}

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
      retryAfterSeconds?: number;
      result: PortalUploadResult;
    };

export async function preflightPortalUpload(
  token: string,
  requestHeaders: Headers,
): Promise<PortalUploadPreflight> {
  const clientIp = getClientIp(requestHeaders);
  const preAuthLimit = getCachedRateLimitConfig(
    "portalUploadsPerMin",
    DEFAULT_PORTAL_UPLOADS_PER_MIN,
  );
  const preAuthResult = rateLimitWithRetryAfter(
    UPLOAD_PRE_AUTH_RATE_LIMIT_NAMESPACE,
    clientIp,
    preAuthLimit,
  );
  if (!preAuthResult.allowed) {
    return {
      ok: false,
      status: 429,
      retryAfterSeconds: preAuthResult.retryAfterSeconds,
      result: {
        ok: false,
        error: await preAuthThrottleMessage(requestHeaders),
      },
    };
  }

  const translations = await getTranslations("Portal.upload");
  const { portalUploadsPerMin } = await getAssessmentSettings();
  rememberRateLimitConfig("portalUploadsPerMin", portalUploadsPerMin);
  const limitResult = rateLimitWithRetryAfter(
    UPLOAD_RATE_LIMIT_NAMESPACE,
    clientIp,
    portalUploadsPerMin,
  );
  if (!limitResult.allowed) {
    return {
      ok: false,
      status: 429,
      retryAfterSeconds: limitResult.retryAfterSeconds,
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

  const assessmentLimit = rateLimitWithRetryAfter(
    UPLOAD_ASSESSMENT_RATE_LIMIT_NAMESPACE,
    access.assessment.id,
    portalUploadsPerMin,
  );
  if (!assessmentLimit.allowed) {
    return {
      ok: false,
      status: 429,
      retryAfterSeconds: assessmentLimit.retryAfterSeconds,
      result: { ok: false, error: translations("tooMany") },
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
}): Promise<PortalUploadStoreResult> {
  const { translations } = input;
  if (!input.file || !(input.file instanceof File) || input.file.size === 0) {
    return { ok: false, status: 400, error: translations("noFile") };
  }

  const question = await getAssessmentQuestion(input.assessmentQuestionId);
  if (
    !question ||
    question.assessmentId !== input.assessmentId ||
    question.type !== "FILE_UPLOAD"
  ) {
    return {
      ok: false,
      status: 400,
      error: translations("invalidQuestion"),
    };
  }

  const visibilityContext = await getAssessmentVisibilityContext(
    input.assessmentId,
  );
  if (!visibilityContext) {
    return {
      ok: false,
      status: 400,
      error: translations("invalidQuestion"),
    };
  }
  const visibleQuestionIds = computeVisibleQuestionIds(
    visibilityContext.questions,
    visibilityContext.responses,
  );
  if (!visibleQuestionIds.has(input.assessmentQuestionId)) {
    return {
      ok: false,
      status: 400,
      error: translations("invalidQuestion"),
    };
  }

  const maxBytes = input.maxUploadMb * 1024 * 1024;
  if (input.file.size > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: translations("tooLarge", { max: input.maxUploadMb }),
    };
  }
  const extension = getUploadExtension(input.file.name);
  if (!input.allowedExtensions.some((allowed) => allowed === extension)) {
    return {
      ok: false,
      status: 400,
      error: translations("badType", { ext: extension }),
    };
  }
  if (isDangerousUploadMime(input.file.type)) {
    return {
      ok: false,
      status: 400,
      error: translations("dangerousType"),
    };
  }

  const buffer = Buffer.from(await input.file.arrayBuffer());
  if (!validateMagicBytes(extension, buffer)) {
    return {
      ok: false,
      status: 400,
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
    return { ok: false, status: 500, error: translations("failed") };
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
    return { ok: false, status: 500, error: translations("failed") };
  }

  if (!result.ok) {
    await deleteRejectedEvidence(storageKey);
    if (result.reason === "tooMany") {
      return {
        ok: false,
        status: 409,
        error: translations("tooManyFiles", {
          max: MAX_EVIDENCE_FILES_PER_QUESTION,
        }),
      };
    }
    if (result.reason === "notFound") {
      return {
        ok: false,
        status: 400,
        error: translations("invalidQuestion"),
      };
    }
    if (result.reason === "locked") {
      return {
        ok: false,
        status: 404,
        error: translations("linkInvalid"),
      };
    }
    return { ok: false, status: 500, error: translations("failed") };
  }

  return {
    ok: true,
    evidence: result.evidence,
    fileNames: result.fileNames,
  };
}
