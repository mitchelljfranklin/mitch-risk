"use server";

import { headers } from "next/headers";

import {
  getAssessmentForSubmissionNotification,
  getAssessmentQuestion,
  isPortalEditable,
  removePortalEvidence,
  saveResponses,
  submitAssessment,
} from "@/lib/db/assessments";
import { addComment } from "@/lib/db/collaboration";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import { COMMENT_MAX_LENGTH } from "@/lib/portal";
import { authorizePortalAccess } from "@/lib/portal-access";
import { getClientIp } from "@/lib/client-ip";
import { sendEmail } from "@/lib/email/mailer";
import { env } from "@/lib/env";
import { dispatchWebhook } from "@/lib/webhooks";
import { isValidPortalSaveRevision } from "@/lib/portal-save-revision";
import { saveProgressSchema } from "@/lib/schemas/portal";
import { getAssessmentSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";
import { rateLimit } from "@/lib/rate-limit";

async function clientIp(): Promise<string> {
  const requestHeaders = await headers();
  return getClientIp(requestHeaders);
}

function preAuthPortalLimit(configuredLimit: number): number {
  return Math.min(configuredLimit * 10, Number.MAX_SAFE_INTEGER);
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
  revision: number,
): Promise<SaveProgressResult> {
  if (!rateLimit("autosave-ip", await clientIp(), 60)) {
    return { ok: false, reason: "rateLimited" };
  }
  const assessment = await getEditablePortalAssessment(token);
  if (!assessment) {
    return { ok: false, reason: "linkInvalid" };
  }
  if (!rateLimit("autosave", assessment.id, 30)) {
    return { ok: false, reason: "rateLimited" };
  }

  const parsed = saveProgressSchema.safeParse({ answers });
  if (!parsed.success) {
    return { ok: false, reason: "invalidInput" };
  }
  if (!isValidPortalSaveRevision(revision)) {
    return { ok: false, reason: "invalidInput" };
  }
  const saved = await saveResponses(token, parsed.data.answers, { revision });
  if (!saved.ok) {
    return { ok: false, reason: saved.stale ? "stale" : "locked" };
  }
  return { ok: true };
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
  if (
    !rateLimit(
      "portal-submit-ip",
      await clientIp(),
      preAuthPortalLimit(portalSubmitPerMin),
    )
  ) {
    return {
      ok: false,
      missing: -1,
      missingQuestionIds: [],
      reason: "rateLimited",
    };
  }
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

  const submitted = await getAssessmentForSubmissionNotification(
    result.assessmentId,
  );

  if (submitted) {
    await logAuditBestEffort(
      null,
      AUDIT_ACTIONS.SUBMIT_ASSESSMENT,
      "Assessment",
      submitted.id,
      undefined,
      submitted.title,
    );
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

  if (submitted?.reviewer?.email) {
    try {
      const appUrl = env.APP_URL;
      await sendEmail(
        submitted.reviewer.email,
        "submission",
        {
          reviewerName: submitted.reviewer.name ?? "Reviewer",
          vendorName: submitted.vendor.name,
          assessmentTitle: submitted.title,
          assessmentUrl: `${appUrl}/assessments/${submitted.id}`,
        },
        { assessmentId: submitted.id },
      );
    } catch (error: unknown) {
      console.error(
        "Failed to send submission notification:",
        error instanceof Error ? error.message : String(error),
      );
      // Notification is best-effort — don't block submission
    }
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
  if (
    !rateLimit(
      "portal-comment-ip",
      await clientIp(),
      preAuthPortalLimit(portalCommentPerMin),
    )
  ) {
    return { ok: false };
  }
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
  const { portalUploadsPerMin } = await getAssessmentSettings();
  if (
    !rateLimit(
      "portal-remove-evidence-ip",
      await clientIp(),
      preAuthPortalLimit(portalUploadsPerMin),
    )
  ) {
    return { ok: false };
  }
  const assessment = await getEditablePortalAssessment(token);
  if (!assessment) return { ok: false };
  if (
    !rateLimit("portal-remove-evidence", assessment.id, portalUploadsPerMin)
  ) {
    return { ok: false };
  }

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
