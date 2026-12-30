import { prisma } from "@/lib/prisma";
import { hasStoredAnswer } from "@/lib/assessment-review";
import {
  computeQuestionVisibility,
  isNoteVisibleToVendor,
  toPortalAnswerValue,
  type PortalAnswers,
} from "@/lib/portal";
import { decryptAccessToken, expiryFromNow } from "@/lib/tokens";
import { refreshVendorScore } from "@/lib/db/scoring";
import { type Prisma } from "../../prisma/generated/prisma/client";

const SEND_BACK_DEDUPE_TYPE = "CLARIFICATION";
const SEND_BACK_CLAIM_STALE_MS = 5 * 60 * 1000;

type LockedAssessmentForSendBack = {
  id: string;
  status: string;
  vendorId: string;
  accessToken: string | null;
  title: string;
  dueDate: Date | null;
  portalRecipients: string[];
  submittedAt: Date | null;
  createdAt: Date;
  vendor: { name: string; contactEmail: string };
};

async function lockAssessmentForSendBack(
  tx: Prisma.TransactionClient,
  assessmentId: string,
): Promise<LockedAssessmentForSendBack | null> {
  const initial = await tx.assessment.findUnique({
    where: { id: assessmentId },
    select: { vendorId: true },
  });
  if (!initial) {
    return null;
  }
  const vendorLocked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "vendors" WHERE id = ${initial.vendorId} FOR UPDATE
  `;
  if (vendorLocked.length === 0) {
    return null;
  }
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "assessments" WHERE id = ${assessmentId} FOR UPDATE
  `;
  if (locked.length === 0) {
    return null;
  }
  return tx.assessment.findUnique({
    where: { id: assessmentId },
    select: {
      id: true,
      status: true,
      vendorId: true,
      accessToken: true,
      title: true,
      dueDate: true,
      portalRecipients: true,
      submittedAt: true,
      createdAt: true,
      vendor: { select: { name: true, contactEmail: true } },
    },
  });
}

async function transitionAssessmentForSendBack(
  tx: Prisma.TransactionClient,
  assessment: LockedAssessmentForSendBack,
  tokenDays: number,
  requireUsableToken: boolean,
): Promise<{ accessToken: string | null } | null> {
  const accessToken = decryptAccessToken(assessment.accessToken);
  if (requireUsableToken && accessToken === null) {
    return null;
  }
  const updated = await tx.assessment.updateMany({
    where: {
      id: assessment.id,
      status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
    },
    data: {
      status: "IN_PROGRESS",
      tokenExpiresAt: expiryFromNow(tokenDays),
      completedAt: null,
    },
  });
  if (updated.count === 0) {
    return null;
  }
  await refreshVendorScore(tx, assessment.vendorId);
  return { accessToken };
}

function clarificationRecipients(
  portalRecipients: string[],
  fallbackEmail: string,
): string[] {
  const rawRecipients =
    portalRecipients.length > 0 ? portalRecipients : [fallbackEmail];
  return [
    ...new Set(rawRecipients.filter((recipient) => recipient.length > 0)),
  ];
}

export function getAssessmentQuestionAssessmentId(id: string) {
  return prisma.assessmentQuestion.findUnique({
    where: { id },
    select: { assessmentId: true },
  });
}

export function getCommentAssessmentId(id: string) {
  return prisma.comment.findUnique({
    where: { id },
    select: { assessmentId: true },
  });
}

export function listComments(
  assessmentId: string,
  assessmentQuestionId?: string,
) {
  return prisma.comment.findMany({
    where: {
      assessmentId,
      assessmentQuestionId: assessmentQuestionId ?? null,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export function addComment(input: {
  assessmentId: string;
  assessmentQuestionId?: string;
  parentId?: string;
  authorType: string;
  authorName: string;
  body: string;
  visibility?: string;
}) {
  return prisma.comment.create({
    data: { ...input, visibility: input.visibility ?? "INTERNAL" },
  });
}

export function getReviewsByAssessment(assessmentId: string) {
  return prisma.answerReview.findMany({
    where: { response: { assessmentId } },
    include: { response: { select: { assessmentQuestionId: true } } },
  });
}

export function setReviewDecision(params: {
  responseId: string;
  reviewerId: string;
  decision: string;
  note?: string;
}) {
  return prisma.answerReview.upsert({
    where: { responseId: params.responseId },
    update: {
      decision: params.decision,
      note: params.note ?? null,
      reviewerId: params.reviewerId,
    },
    create: {
      responseId: params.responseId,
      decision: params.decision,
      note: params.note ?? null,
      reviewerId: params.reviewerId,
    },
  });
}

export function markUnderReview(assessmentId: string) {
  return prisma.assessment.updateMany({
    where: { id: assessmentId, status: "SUBMITTED" },
    data: { status: "UNDER_REVIEW" },
  });
}

export type ReviewDecisionOutcome = {
  applied: boolean;
  changed: boolean;
};

export type ApplyReviewDecisionParams = {
  assessmentId: string;
  responseId: string;
  reviewerId: string;
  reviewerName: string;
  decision: string;
  note?: string;
  previousReviewComment?: (previous: {
    decision: string;
    note: string;
  }) => string;
};

export async function applyReviewDecisionWithOutcome(
  params: ApplyReviewDecisionParams,
): Promise<ReviewDecisionOutcome> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "assessments" WHERE id = ${params.assessmentId} FOR UPDATE
    `;
    if (locked.length === 0) {
      return { applied: false, changed: false };
    }
    const assessment = await tx.assessment.findUnique({
      where: { id: params.assessmentId },
      select: { status: true },
    });
    if (
      !assessment ||
      (assessment.status !== "SUBMITTED" &&
        assessment.status !== "UNDER_REVIEW")
    ) {
      return { applied: false, changed: false };
    }
    const response = await tx.response.findFirst({
      where: { id: params.responseId, assessmentId: params.assessmentId },
      select: { assessmentQuestionId: true },
    });
    if (!response) {
      return { applied: false, changed: false };
    }
    const existing = await tx.answerReview.findUnique({
      where: { responseId: params.responseId },
      select: { decision: true, note: true, reviewerId: true },
    });
    const reviewDecisionChanged =
      existing !== null &&
      (existing.decision !== params.decision ||
        (existing.note ?? null) !== (params.note ?? null));
    if (
      reviewDecisionChanged &&
      existing?.note &&
      isNoteVisibleToVendor(existing.decision) &&
      params.previousReviewComment
    ) {
      await tx.comment.create({
        data: {
          assessmentId: params.assessmentId,
          assessmentQuestionId: response.assessmentQuestionId,
          authorType: "INTERNAL",
          authorName: params.reviewerName,
          body: params.previousReviewComment({
            decision: existing.decision,
            note: existing.note,
          }),
          visibility: "VENDOR",
        },
      });
    }
    await tx.answerReview.upsert({
      where: { responseId: params.responseId },
      update: {
        decision: params.decision,
        note: params.note ?? null,
        reviewerId: params.reviewerId,
      },
      create: {
        responseId: params.responseId,
        decision: params.decision,
        note: params.note ?? null,
        reviewerId: params.reviewerId,
      },
    });
    await tx.assessment.updateMany({
      where: { id: params.assessmentId, status: "SUBMITTED" },
      data: { status: "UNDER_REVIEW" },
    });
    const changed =
      existing === null ||
      reviewDecisionChanged ||
      existing.reviewerId !== params.reviewerId ||
      assessment.status === "SUBMITTED";
    return { applied: true, changed };
  });
}

export async function applyReviewDecision(
  params: ApplyReviewDecisionParams,
): Promise<boolean> {
  const outcome = await applyReviewDecisionWithOutcome(params);
  return outcome.applied;
}

export async function sendBackToVendor(
  assessmentId: string,
  tokenDays = 30,
  options: { requireUsableToken?: boolean } = {},
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const assessment = await lockAssessmentForSendBack(tx, assessmentId);
    if (
      !assessment ||
      (assessment.status !== "SUBMITTED" &&
        assessment.status !== "UNDER_REVIEW")
    ) {
      return false;
    }
    const transition = await transitionAssessmentForSendBack(
      tx,
      assessment,
      tokenDays,
      options.requireUsableToken ?? false,
    );
    return transition !== null;
  });
}

export type SendBackClaim = {
  mode: "started" | "resumed";
  recipients: string[];
  accessToken: string;
  title: string;
  dueDate: Date | null;
  vendorName: string;
  cycleKey: string;
};

export async function claimSendBackToVendor(
  assessmentId: string,
  tokenDays = 30,
): Promise<SendBackClaim | null> {
  return prisma.$transaction(async (tx) => {
    const assessment = await lockAssessmentForSendBack(tx, assessmentId);
    if (!assessment) {
      return null;
    }
    const cycleKey = (
      assessment.submittedAt ?? assessment.createdAt
    ).toISOString();
    if (
      assessment.status === "SUBMITTED" ||
      assessment.status === "UNDER_REVIEW"
    ) {
      const transition = await transitionAssessmentForSendBack(
        tx,
        assessment,
        tokenDays,
        true,
      );
      if (!transition?.accessToken) {
        return null;
      }
      const recipients = clarificationRecipients(
        assessment.portalRecipients,
        assessment.vendor.contactEmail,
      );
      const claimedAt = new Date();
      if (recipients.length > 0) {
        await tx.notificationDedupe.createMany({
          data: recipients.map((sentTo) => ({
            assessmentId,
            type: SEND_BACK_DEDUPE_TYPE,
            sentTo,
            dedupeKey: cycleKey,
            status: "PENDING",
            sentAt: claimedAt,
          })),
          skipDuplicates: true,
        });
      }
      return {
        mode: "started",
        recipients,
        accessToken: transition.accessToken,
        title: assessment.title,
        dueDate: assessment.dueDate,
        vendorName: assessment.vendor.name,
        cycleKey,
      };
    }
    if (assessment.status !== "IN_PROGRESS") {
      return null;
    }
    const accessToken = decryptAccessToken(assessment.accessToken);
    if (!accessToken) {
      return null;
    }
    const rows = await tx.notificationDedupe.findMany({
      where: {
        assessmentId,
        type: SEND_BACK_DEDUPE_TYPE,
        dedupeKey: cycleKey,
      },
      select: { sentTo: true, status: true, sentAt: true },
    });
    if (rows.length === 0) {
      return null;
    }
    const claimedAt = new Date();
    const staleCutoff = new Date(
      claimedAt.getTime() - SEND_BACK_CLAIM_STALE_MS,
    );
    const hasActivePending = rows.some(
      (row) => row.status === "PENDING" && row.sentAt >= staleCutoff,
    );
    if (hasActivePending) {
      return null;
    }
    const retryRecipients = rows
      .filter(
        (row) =>
          row.status === "FAILED" ||
          (row.status === "PENDING" && row.sentAt < staleCutoff),
      )
      .map((row) => row.sentTo);
    if (retryRecipients.length === 0) {
      return null;
    }
    await tx.notificationDedupe.updateMany({
      where: {
        assessmentId,
        type: SEND_BACK_DEDUPE_TYPE,
        dedupeKey: cycleKey,
        sentTo: { in: retryRecipients },
      },
      data: { status: "PENDING", sentAt: claimedAt },
    });
    return {
      mode: "resumed",
      recipients: retryRecipients,
      accessToken,
      title: assessment.title,
      dueDate: assessment.dueDate,
      vendorName: assessment.vendor.name,
      cycleKey,
    };
  });
}

export async function setClarificationRecipientStatus(params: {
  assessmentId: string;
  cycleKey: string;
  sentTo: string;
  sent: boolean;
}): Promise<void> {
  await prisma.notificationDedupe.updateMany({
    where: {
      assessmentId: params.assessmentId,
      type: SEND_BACK_DEDUPE_TYPE,
      dedupeKey: params.cycleKey,
      sentTo: params.sentTo,
    },
    data: {
      status: params.sent ? "SENT" : "FAILED",
      sentAt: new Date(),
    },
  });
}

export async function hasRetryableClarificationEmails(
  assessmentId: string,
): Promise<boolean> {
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: { submittedAt: true, createdAt: true },
  });
  if (!assessment) {
    return false;
  }
  const cycleKey = (
    assessment.submittedAt ?? assessment.createdAt
  ).toISOString();
  const staleCutoff = new Date(Date.now() - SEND_BACK_CLAIM_STALE_MS);
  const row = await prisma.notificationDedupe.findFirst({
    where: {
      assessmentId,
      type: SEND_BACK_DEDUPE_TYPE,
      dedupeKey: cycleKey,
      OR: [
        { status: "FAILED" },
        { status: "PENDING", sentAt: { lt: staleCutoff } },
      ],
    },
    select: { id: true },
  });
  return row !== null;
}

export async function reopenReview(assessmentId: string): Promise<boolean> {
  const result = await prisma.assessment.updateMany({
    where: { id: assessmentId, status: "COMPLETED" },
    data: { status: "UNDER_REVIEW", completedAt: null },
  });
  return result.count > 0;
}

export async function finalizeAssessment(
  assessmentId: string,
): Promise<{ ok: boolean; missing: number; reason?: "unanswered" }> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "assessments" WHERE id = ${assessmentId} FOR UPDATE
    `;
    if (locked.length === 0) {
      return { ok: false, missing: 0 };
    }
    const assessment = await tx.assessment.findUnique({
      where: { id: assessmentId },
      select: { status: true },
    });
    if (
      !assessment ||
      (assessment.status !== "SUBMITTED" &&
        assessment.status !== "UNDER_REVIEW")
    ) {
      return { ok: false, missing: 0 };
    }

    const [questions, responses] = await Promise.all([
      tx.assessmentQuestion.findMany({
        where: { assessmentId },
        select: { id: true, conditionalLogic: true },
      }),
      tx.response.findMany({
        where: { assessmentId },
        include: { review: true },
      }),
    ]);
    const answers: PortalAnswers = {};
    for (const response of responses) {
      answers[response.assessmentQuestionId] = {
        value: toPortalAnswerValue(response.value),
        isNotApplicable: response.isNotApplicable,
      };
    }
    const visibility = computeQuestionVisibility(questions, answers);
    const visibleResponses = responses.filter(
      (response) => visibility.get(response.assessmentQuestionId) !== false,
    );

    const savedResponses = visibleResponses.filter(
      (response) =>
        !response.isNotApplicable && hasStoredAnswer(response.value),
    );
    if (
      visibleResponses.length === 0 ||
      (savedResponses.length === 0 &&
        visibleResponses.some((response) => !response.isNotApplicable))
    ) {
      return {
        ok: false,
        missing: 0,
        reason: "unanswered" as const,
      };
    }
    const unreviewed = savedResponses.filter(
      (response) => !response.review || response.review.decision !== "APPROVED",
    ).length;

    if (unreviewed > 0) {
      return { ok: false, missing: unreviewed };
    }

    const result = await tx.assessment.updateMany({
      where: {
        id: assessmentId,
        status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
      },
      data: { status: "COMPLETED", completedAt: new Date() },
    });

    return { ok: result.count > 0, missing: 0 };
  });
}
