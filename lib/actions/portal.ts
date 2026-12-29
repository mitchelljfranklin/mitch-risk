"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";

import {
  appendPortalEvidence,
  getAssessmentQuestion,
  isPortalEditable,
  removePortalEvidence,
  saveResponses,
  submitAssessment,
} from "@/lib/db/assessments";
import { addComment } from "@/lib/db/collaboration";
import { AUDIT_ACTIONS, logAudit } from "@/lib/db/audit";
import {
  COMMENT_MAX_LENGTH,
  MAX_EVIDENCE_FILES_PER_QUESTION,
} from "@/lib/portal";
import { authorizePortalAccess } from "@/lib/portal-access";
import { getClientIp } from "@/lib/client-ip";
import { sendEmail } from "@/lib/email/mailer";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { dispatchWebhook } from "@/lib/webhooks";
import { saveProgressSchema } from "@/lib/schemas/portal";
import { getAssessmentSettings, getFileSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import { hashToken } from "@/lib/tokens";
import { rateLimit } from "@/lib/rate-limit";
import {
  isDangerousUploadMime,
  validateMagicBytes,
} from "@/lib/upload-validation";

async function clientIp(): Promise<string> {
  const requestHeaders = await headers();
  return getClientIp(requestHeaders);
}

async function getEditablePortalAssessment(token: string) {
  const access = await authorizePortalAccess(token);
  if (!access.ok) {
    return null;
  }
  if (
    !isPortalEditable(
      access.assessment.status,
      access.assessment.tokenExpiresAt,
    )
  ) {
    return null;
  }
  return access.assessment;
}

export type SaveProgressResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        "linkInvalid" | "rateLimited" | "invalidInput" | "locked" | "stale";
    };

export async function saveProgressAction(
  token: string,
  answers: unknown,
  revision?: number,
): Promise<SaveProgressResult> {
  const assessment = await getEditablePortalAssessment(token);
  if (!assessment) {
    return { ok: false, reason: "linkInvalid" };
  }
  if (!rateLimit("autosave", assessment.id, 30)) {
    return { ok: false, reason: "rateLimited" };
  }
  if (!rateLimit("autosave-ip", await clientIp(), 60)) {
    return { ok: false, reason: "rateLimited" };
  }

  const parsed = saveProgressSchema.safeParse({ answers });
  if (!parsed.success) {
    return { ok: false, reason: "invalidInput" };
  }
  if (
    revision !== undefined &&
    (!Number.isSafeInteger(revision) || revision <= 0)
  ) {
    return { ok: false, reason: "invalidInput" };
  }
  const saved = await saveResponses(
    token,
    parsed.data.answers,
    revision === undefined ? {} : { revision },
  );
  if (!saved.ok) {
    return { ok: false, reason: saved.stale ? "stale" : "locked" };
  }
  return { ok: true };
}

export type UploadResult =
  | {
      ok: true;
      evidence: { id: string; fileName: string; assessmentQuestionId: string };
      fileNames: string[];
    }
  | { ok: false; error: string };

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

export async function uploadEvidenceAction(
  formData: FormData,
): Promise<UploadResult> {
  const translations = await getTranslations("Portal.upload");
  const { portalUploadsPerMin } = await getAssessmentSettings();
  if (!rateLimit("upload", await clientIp(), portalUploadsPerMin)) {
    return { ok: false, error: translations("tooMany") };
  }

  const token = String(formData.get("token") ?? "");
  const assessmentQuestionId = String(
    formData.get("assessmentQuestionId") ?? "",
  );
  const file = formData.get("file");

  const assessment = await getEditablePortalAssessment(token);
  if (!assessment) {
    return { ok: false, error: translations("linkInvalid") };
  }
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: translations("noFile") };
  }

  const question = await getAssessmentQuestion(assessmentQuestionId);
  if (
    !question ||
    question.assessmentId !== assessment.id ||
    question.type !== "FILE_UPLOAD"
  ) {
    return { ok: false, error: translations("invalidQuestion") };
  }

  const fileSettings = await getFileSettings();
  const maxBytes = fileSettings.maxUploadMb * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: translations("tooLarge", { max: fileSettings.maxUploadMb }),
    };
  }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (
    fileSettings.allowedExtensions.length > 0 &&
    !fileSettings.allowedExtensions.some((ext) => ext === extension)
  ) {
    return { ok: false, error: translations("badType", { ext: extension }) };
  }
  if (isDangerousUploadMime(file.type)) {
    return { ok: false, error: translations("dangerousType") };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!validateMagicBytes(extension, buffer)) {
    return {
      ok: false,
      error: translations("mismatch", { ext: extension }),
    };
  }

  const storageKey = toManagedStorageKey(
    `${assessment.id}/${randomBytes(8).toString("hex")}-${sanitizeFileName(file.name)}`,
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
      token,
      assessmentQuestionId,
      fileName: file.name,
      storageKey,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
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

export type SubmitPortalResult =
  | {
      ok: true;
      missing: number;
      missingQuestionIds: string[];
    }
  | {
      ok: false;
      missing: number;
      missingQuestionIds: string[];
      reason: "linkInvalid" | "rateLimited" | "locked" | "missingRequired";
    };

export async function submitPortalAction(
  token: string,
): Promise<SubmitPortalResult> {
  const { portalSubmitPerMin } = await getAssessmentSettings();
  const assessment = await getEditablePortalAssessment(token);
  if (!assessment) {
    return {
      ok: false,
      missing: -1,
      missingQuestionIds: [],
      reason: "linkInvalid",
    };
  }
  if (!rateLimit("submit", assessment.id, portalSubmitPerMin)) {
    return {
      ok: false,
      missing: -1,
      missingQuestionIds: [],
      reason: "rateLimited",
    };
  }

  const result = await submitAssessment(token);
  if (!result.ok) {
    if (result.missing > 0) {
      return { ...result, reason: "missingRequired" };
    }
    return { ...result, reason: "locked" };
  }

  const submitted = await prisma.assessment.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      title: true,
      score: true,
      vendor: { select: { name: true } },
    },
  });

  if (submitted) {
    try {
      await logAudit(
        null,
        AUDIT_ACTIONS.SUBMIT_ASSESSMENT,
        "Assessment",
        submitted.id,
        undefined,
        submitted.title,
      );
    } catch (error: unknown) {
      console.error(
        "Failed to record assessment submission audit:",
        error instanceof Error ? error.message : String(error),
      );
    }
    void dispatchWebhook("ASSESSMENT_SUBMITTED", {
      assessmentId: submitted.id,
      assessmentTitle: submitted.title,
      vendorName: submitted.vendor.name,
      score: submitted.score,
      submittedAt: new Date().toISOString(),
    }).catch((error: unknown) => {
      console.error(
        "Failed to dispatch assessment-submitted webhook:",
        error instanceof Error ? error.message : String(error),
      );
    });
  }

  try {
    const assessment = await prisma.assessment.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        id: true,
        title: true,
        reviewerId: true,
        vendor: { select: { name: true } },
        reviewer: { select: { email: true, name: true } },
      },
    });

    if (assessment?.reviewer?.email) {
      const appUrl = env.APP_URL;
      await sendEmail(
        assessment.reviewer.email,
        "submission",
        {
          reviewerName: assessment.reviewer.name ?? "Reviewer",
          vendorName: assessment.vendor.name,
          assessmentTitle: assessment.title,
          assessmentUrl: `${appUrl}/assessments/${assessment.id}`,
        },
        { assessmentId: assessment.id },
      );
    }
  } catch (error: unknown) {
    console.error(
      "Failed to send submission notification:",
      error instanceof Error ? error.message : String(error),
    );
    // Notification is best-effort — don't block submission
  }

  return {
    ok: true,
    missing: result.missing,
    missingQuestionIds: result.missingQuestionIds,
  };
}

export async function vendorAddCommentAction(
  token: string,
  assessmentQuestionId: string,
  body: string,
): Promise<{ ok: boolean }> {
  const trimmed = body.trim();
  if (!trimmed || trimmed.length > COMMENT_MAX_LENGTH) {
    return { ok: false };
  }

  const { portalCommentPerMin } = await getAssessmentSettings();
  const assessment = await getEditablePortalAssessment(token);
  if (!assessment) {
    return { ok: false };
  }
  if (!rateLimit("vendor-comment", assessment.id, portalCommentPerMin)) {
    return { ok: false };
  }

  const question = await getAssessmentQuestion(assessmentQuestionId);
  if (!question || question.assessmentId !== assessment.id) {
    return { ok: false };
  }

  await addComment({
    assessmentId: assessment.id,
    assessmentQuestionId,
    authorType: "VENDOR",
    authorName: "Vendor",
    body: trimmed,
    visibility: "VENDOR",
  });

  return { ok: true };
}

export type RemoveEvidenceResult =
  | {
      ok: true;
      assessmentQuestionId: string | null;
      fileNames: string[];
    }
  | { ok: false };

export async function removePortalEvidenceAction(
  evidenceId: string,
  token: string,
): Promise<RemoveEvidenceResult> {
  const assessment = await getEditablePortalAssessment(token);
  if (!assessment) return { ok: false };

  let result;
  try {
    result = await removePortalEvidence({ token, evidenceId });
  } catch (error: unknown) {
    console.error(
      "Failed to remove portal evidence:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false };
  }
  if (!result.ok) return { ok: false };

  try {
    await storage.delete(result.storageKey);
  } catch (error: unknown) {
    console.error(
      "Failed to delete evidence storage:",
      error instanceof Error ? error.message : String(error),
    );
    // Best-effort; orphan-sweep cron cleans any leftovers.
  }

  return {
    ok: true,
    assessmentQuestionId: result.assessmentQuestionId,
    fileNames: result.fileNames,
  };
}
