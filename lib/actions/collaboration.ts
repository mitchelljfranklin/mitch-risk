"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import { getCurrentUser, requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import {
  addComment,
  applyReviewDecisionWithOutcome,
  claimSendBackToVendor,
  finalizeAssessment,
  getAssessmentQuestionAssessmentId,
  getCommentAssessmentId,
  reopenReview,
  setClarificationRecipientStatus,
} from "@/lib/db/collaboration";
import { getAssessmentTitle } from "@/lib/db/assessments";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import { sendEmail } from "@/lib/email/mailer";
import { env } from "@/lib/env";
import { COMMENT_MAX_LENGTH, REVIEW_NOTE_MAX_LENGTH } from "@/lib/portal";
import { getField } from "@/lib/utils";
import { isPrismaNotFoundOrReferenceError } from "@/lib/prisma-errors";

const VALID_DECISIONS = ["APPROVED", "CLARIFICATION_REQUESTED"];
const VALID_VISIBILITIES = ["INTERNAL", "VENDOR"];

export type SavedReviewDecision = {
  decision: string;
  note: string;
};

export type CollaborationActionState =
  | { ok: boolean; message?: string; savedReview?: SavedReviewDecision }
  | undefined;

export async function addCommentAction(
  _previousState: CollaborationActionState,
  formData: FormData,
): Promise<CollaborationActionState> {
  await requirePermission(PERMISSIONS.ASSESSMENTS_REVIEW);
  const errorTranslations = await getTranslations("Assessments.errors");
  const assessmentId = getField(formData, "assessmentId");
  const assessmentQuestionId =
    getField(formData, "assessmentQuestionId") || undefined;
  const parentId = getField(formData, "parentId") || undefined;
  const body = getField(formData, "body").trim();
  const visibility = getField(formData, "visibility") || "INTERNAL";
  if (!body) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }
  // The portal enforces this cap on vendors; internal authors get the same
  // guard so oversized bodies can't bloat pages where comments render inline.
  if (body.length > COMMENT_MAX_LENGTH) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }
  // A typo'd visibility value would change who can read the content.
  if (!VALID_VISIBILITIES.includes(visibility)) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }
  const assessment = await getAssessmentTitle(assessmentId);
  if (!assessment) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }
  if (assessmentQuestionId) {
    const question =
      await getAssessmentQuestionAssessmentId(assessmentQuestionId);
    if (!question || question.assessmentId !== assessmentId) {
      return { ok: false, message: errorTranslations("invalidInput") };
    }
  }
  // Replies must stay within the same assessment as their parent thread.
  if (parentId) {
    const parentComment = await getCommentAssessmentId(parentId);
    if (!parentComment || parentComment.assessmentId !== assessmentId) {
      return { ok: false, message: errorTranslations("invalidInput") };
    }
  }

  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }

  try {
    await addComment({
      assessmentId,
      assessmentQuestionId,
      parentId,
      authorType: "INTERNAL",
      authorName: user.name ?? user.email ?? "Reviewer",
      body,
      visibility,
    });
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) {
      return { ok: false, message: errorTranslations("invalidInput") };
    }
    throw error;
  }
  await logAuditBestEffort(
    user.id,
    AUDIT_ACTIONS.ADD_COMMENT,
    "Assessment",
    assessmentId,
    {
      visibility,
      excerpt: body.replace(/\s+/g, " ").trim().slice(0, 140),
    },
  );
  return { ok: true };
}

export async function reviewAction(
  _previousState: CollaborationActionState,
  formData: FormData,
): Promise<CollaborationActionState> {
  await requirePermission(PERMISSIONS.ASSESSMENTS_REVIEW);
  const translations = await getTranslations("Assessments.detail.review");
  const errorTranslations = await getTranslations("Assessments.errors");
  const assessmentId = getField(formData, "assessmentId");
  const responseId = getField(formData, "responseId");
  const decision = getField(formData, "decision");
  const note = getField(formData, "note") || undefined;
  if (note && note.length > REVIEW_NOTE_MAX_LENGTH) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }

  if (!VALID_DECISIONS.includes(decision)) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }

  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }

  const outcome = await applyReviewDecisionWithOutcome({
    assessmentId,
    responseId,
    reviewerId: user.id,
    reviewerName: user.name ?? user.email ?? "Reviewer",
    decision,
    note,
    previousReviewComment: ({
      decision: previousDecisionValue,
      note: previousNote,
    }) => {
      const previousDecision =
        previousDecisionValue === "CLARIFICATION_REQUESTED"
          ? translations("clarificationRequested")
          : translations("approved");
      return translations("previousReview", {
        decision: previousDecision,
        note: previousNote,
      });
    },
  });
  if (!outcome.applied) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }

  if (outcome.changed) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.REVIEW_DECISION,
      "Response",
      responseId,
      {
        decision,
        note,
      },
    );
  }

  return {
    ok: true,
    savedReview: {
      decision,
      note: note ?? "",
    },
  };
}

export type SendBackState =
  | { ok: boolean; message?: string; warning?: boolean; refresh?: boolean }
  | undefined;

export async function sendBackToVendorAction(
  _previousState: SendBackState,
  formData: FormData,
): Promise<SendBackState> {
  await requirePermission(PERMISSIONS.ASSESSMENTS_REVIEW);
  const translations = await getTranslations("Assessments.errors");
  const assessmentId = getField(formData, "assessmentId");
  const message = getField(formData, "message").trim();
  if (message.length > COMMENT_MAX_LENGTH) {
    return { ok: false, message: translations("invalidInput") };
  }

  const sendBackTranslations = await getTranslations(
    "Assessments.detail.sendBack",
  );
  const user = await getCurrentUser();
  const claim = await claimSendBackToVendor(assessmentId, 30);
  if (!claim) {
    return { ok: false, message: translations("invalidInput") };
  }

  if (claim.mode === "started" && user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.SEND_BACK_TO_VENDOR,
      "Assessment",
      assessmentId,
    );
  }

  const portalUrl = `${env.APP_URL}/portal/${claim.accessToken}`;
  let allEmailsSent = true;
  for (const recipient of claim.recipients) {
    let sent = false;
    try {
      const result = await sendEmail(
        recipient,
        "clarification",
        {
          vendorName: claim.vendorName,
          assessmentTitle: claim.title,
          portalUrl,
          dueDate: claim.dueDate
            ? claim.dueDate.toISOString().slice(0, 10)
            : "",
          message: message || sendBackTranslations("emailFallback"),
        },
        {
          assessmentId,
          sentById: user?.id,
          dedupeKey: claim.cycleKey,
        },
      );
      sent = result.ok;
    } catch (error: unknown) {
      console.error(
        "Failed to send clarification email:",
        error instanceof Error ? error.message : String(error),
      );
    }
    await setClarificationRecipientStatus({
      assessmentId,
      cycleKey: claim.cycleKey,
      sentTo: recipient,
      sent,
    });
    if (!sent) {
      allEmailsSent = false;
    }
  }
  if (!allEmailsSent) {
    return {
      ok: false,
      message: translations("emailFailedRetry"),
      refresh: true,
    };
  }
  return { ok: true };
}

export async function reopenReviewAction(formData: FormData) {
  await requirePermission(PERMISSIONS.ASSESSMENTS_REVIEW);
  const assessmentId = getField(formData, "assessmentId");
  const reopened = await reopenReview(assessmentId);
  if (!reopened) {
    return;
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.REOPEN_REVIEW,
      "Assessment",
      assessmentId,
    );
  }
  revalidatePath(`/assessments/${assessmentId}`);
}

export type FinalizeState = { ok: boolean; message: string } | undefined;

export async function finalizeWithStateAction(
  previousState: FinalizeState,
  formData: FormData,
): Promise<FinalizeState> {
  await requirePermission(PERMISSIONS.ASSESSMENTS_REVIEW);
  const translations = await getTranslations("Assessments.errors");
  const assessmentId = getField(formData, "assessmentId");
  const result = await finalizeAssessment(assessmentId);
  if (!result.ok) {
    return {
      ok: false,
      message:
        result.missing > 0
          ? translations("missingReviews", { count: result.missing })
          : result.reason === "unanswered"
            ? translations("noAnsweredResponses")
            : translations("invalidInput"),
    };
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.FINALIZE_ASSESSMENT,
      "Assessment",
      assessmentId,
    );
  }
  return { ok: true, message: "" };
}
