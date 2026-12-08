"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";

import {
  createEvidence,
  deleteEvidenceForQuestion,
  getAssessmentQuestion,
  getEvidence,
  isPortalEditable,
  saveResponses,
  submitAssessment,
} from "@/lib/db/assessments";
import { addComment } from "@/lib/db/collaboration";
import { COMMENT_MAX_LENGTH } from "@/lib/portal";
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

export async function saveProgressAction(
  token: string,
  answers: unknown,
): Promise<{ ok: boolean }> {
  const assessment = await getEditablePortalAssessment(token);
  if (!assessment) {
    return { ok: false };
  }
  if (!rateLimit("autosave", assessment.id, 30)) {
    return { ok: false };
  }
  if (!rateLimit("autosave-ip", await clientIp(), 60)) {
    return { ok: false };
  }

  const parsed = saveProgressSchema.safeParse({ answers });
  if (!parsed.success) {
    return { ok: false };
  }
  return saveResponses(token, parsed.data.answers);
}

export type UploadResult =
  | {
      ok: true;
      evidence: { id: string; fileName: string; assessmentQuestionId: string };
    }
  | { ok: false; error: string };

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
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
  if (!question || question.assessmentId !== assessment.id) {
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
    !fileSettings.allowedExtensions.includes(extension)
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

  await deleteEvidenceForQuestion(assessment.id, assessmentQuestionId);
  const storageKey = toManagedStorageKey(
    `${assessment.id}/${randomBytes(8).toString("hex")}-${sanitizeFileName(file.name)}`,
  );
  await storage.save(storageKey, buffer);

  const evidence = await createEvidence({
    assessmentId: assessment.id,
    assessmentQuestionId,
    fileName: file.name,
    storageKey,
    mimeType: file.type || "application/octet-stream",
    sizeBytes: file.size,
  });

  await saveResponses(token, [
    { assessmentQuestionId, value: file.name, isNotApplicable: false },
  ]);

  return {
    ok: true,
    evidence: {
      id: evidence.id,
      fileName: evidence.fileName,
      assessmentQuestionId,
    },
  };
}

export async function submitPortalAction(token: string): Promise<{
  ok: boolean;
  missing: number;
  missingQuestionIds: string[];
}> {
  const { portalSubmitPerMin } = await getAssessmentSettings();
  const assessment = await getEditablePortalAssessment(token);
  if (!assessment) {
    return { ok: false, missing: -1, missingQuestionIds: [] };
  }
  if (!rateLimit("submit", assessment.id, portalSubmitPerMin)) {
    return { ok: false, missing: -1, missingQuestionIds: [] };
  }

  const result = await submitAssessment(token);
  if (!result.ok) return result;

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
    dispatchWebhook("ASSESSMENT_SUBMITTED", {
      assessmentId: submitted.id,
      assessmentTitle: submitted.title,
      vendorName: submitted.vendor.name,
      score: submitted.score,
      submittedAt: new Date().toISOString(),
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

  return result;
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

export async function removePortalEvidenceAction(
  evidenceId: string,
  token: string,
): Promise<void> {
  const assessment = await getEditablePortalAssessment(token);
  if (!assessment) return;

  const evidence = await getEvidence(evidenceId);
  if (!evidence || evidence.assessmentId !== assessment.id) return;

  await prisma.evidence.delete({ where: { id: evidenceId } });
  try {
    await storage.delete(evidence.storageKey);
  } catch (error: unknown) {
    console.error(
      "Failed to delete evidence storage:",
      error instanceof Error ? error.message : String(error),
    );
    // Best-effort; orphan-sweep cron cleans any leftovers.
  }
}
