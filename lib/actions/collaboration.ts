"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import { getCurrentUser, requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import {
  addComment,
  applyReviewDecision,
  finalizeAssessment,
  reopenReview,
  sendBackToVendor,
} from "@/lib/db/collaboration";
import { getAssessmentRecipients } from "@/lib/db/assessments";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import { sendEmail } from "@/lib/email/mailer";
import { env } from "@/lib/env";
import { COMMENT_MAX_LENGTH, REVIEW_NOTE_MAX_LENGTH } from "@/lib/portal";
import { getField } from "@/lib/utils";
import { prisma } from "@/lib/prisma";

const VALID_DECISIONS = ["APPROVED", "CLARIFICATION_REQUESTED"];
const VALID_VISIBILITIES = ["INTERNAL", "VENDOR"];

export async function addCommentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.ASSESSMENTS_REVIEW);
  const assessmentId = getField(formData, "assessmentId");
  const assessmentQuestionId =
    getField(formData, "assessmentQuestionId") || undefined;
  const parentId = getField(formData, "parentId") || undefined;
  const body = getField(formData, "body").trim();
  const visibility = getField(formData, "visibility") || "INTERNAL";
  if (!body) {
    return;
  }
  // The portal enforces this cap on vendors; internal authors get the same
  // guard so oversized bodies can't bloat pages where comments render inline.
  if (body.length > COMMENT_MAX_LENGTH) {
    return;
  }
  // A typo'd visibility value would change who can read the content.
  if (!VALID_VISIBILITIES.includes(visibility)) {
    return;
  }
  if (assessmentQuestionId) {
    const question = await prisma.assessmentQuestion.findUnique({
      where: { id: assessmentQuestionId },
      select: { assessmentId: true },
    });
    if (!question || question.assessmentId !== assessmentId) {
      return;
    }
  }
  // Replies must stay within the same assessment as their parent thread.
  if (parentId) {
    const parentComment = await prisma.comment.findUnique({
      where: { id: parentId },
      select: { assessmentId: true },
    });
    if (!parentComment || parentComment.assessmentId !== assessmentId) {
      return;
    }
  }

  const user = await getCurrentUser();
  if (!user) {
    return;
  }

  await addComment({
    assessmentId,
    assessmentQuestionId,
    parentId,
    authorType: "INTERNAL",
    authorName: user.name ?? user.email ?? "Reviewer",
    body,
    visibility,
  });
  await logAudit(
    user.id,
    AUDIT_ACTIONS.ADD_COMMENT,
    "Assessment",
    assessmentId,
    {
      visibility,
      excerpt: body.replace(/\s+/g, " ").trim().slice(0, 140),
    },
  );
  revalidatePath(`/assessments/${assessmentId}`);
}

export async function reviewAction(formData: FormData) {
  await requirePermission(PERMISSIONS.ASSESSMENTS_REVIEW);
  const translations = await getTranslations("Assessments.detail.review");
  const assessmentId = getField(formData, "assessmentId");
  const responseId = getField(formData, "responseId");
  const decision = getField(formData, "decision");
  const note = getField(formData, "note") || undefined;
  if (note && note.length > REVIEW_NOTE_MAX_LENGTH) {
    return;
  }

  if (!VALID_DECISIONS.includes(decision)) {
    return;
  }

  const user = await getCurrentUser();
  if (!user) {
    return;
  }

  const applied = await applyReviewDecision({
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
  if (!applied) {
    return;
  }

  await logAudit(
    user.id,
    AUDIT_ACTIONS.REVIEW_DECISION,
    "Response",
    responseId,
    {
      decision,
      note,
    },
  );

  revalidatePath(`/assessments/${assessmentId}`);
}

export type SendBackState =
  { ok: boolean; message?: string; warning?: boolean } | undefined;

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

  const details = await getAssessmentRecipients(assessmentId);
  if (
    !details ||
    (details.status !== "SUBMITTED" && details.status !== "UNDER_REVIEW") ||
    !details.accessToken ||
    !details.tokenHash
  ) {
    return { ok: false, message: translations("invalidInput") };
  }
  const sendBackTranslations = await getTranslations(
    "Assessments.detail.sendBack",
  );
  const recipients =
    details.portalRecipients.length > 0
      ? details.portalRecipients
      : [details.vendor.contactEmail];
  const user = await getCurrentUser();
  const portalUrl = `${env.APP_URL}/portal/${details.accessToken}`;
  let allEmailsSent = true;

  for (const recipient of recipients) {
    if (!recipient) continue;
    const sent = await sendEmail(
      recipient,
      "clarification",
      {
        vendorName: details.vendor.name,
        assessmentTitle: details.title,
        portalUrl,
        dueDate: details.dueDate
          ? details.dueDate.toISOString().slice(0, 10)
          : "",
        message: message || sendBackTranslations("emailFallback"),
      },
      { assessmentId, sentById: user?.id },
    );
    if (!sent.ok) {
      allEmailsSent = false;
    }
  }
  if (!allEmailsSent) {
    return { ok: false, message: translations("emailFailed") };
  }

  const sentBack = await sendBackToVendor(assessmentId, 30, {
    requireUsableToken: true,
  });
  if (!sentBack) {
    return { ok: false, message: translations("invalidInput") };
  }

  if (user) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.SEND_BACK_TO_VENDOR,
      "Assessment",
      assessmentId,
    );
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
    await logAudit(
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
          : translations("invalidInput"),
    };
  }
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.FINALIZE_ASSESSMENT,
      "Assessment",
      assessmentId,
    );
  }
  return { ok: true, message: "" };
}
