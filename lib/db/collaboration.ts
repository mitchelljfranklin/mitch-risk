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

export function listComments(
  assessmentId: string,
  assessmentQuestionId?: string,
) {
  return prisma.comment.findMany({
    where: {
      assessmentId,
      assessmentQuestionId: assessmentQuestionId ?? null,
    },
    orderBy: { createdAt: "asc" },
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

export async function applyReviewDecision(params: {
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
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "assessments" WHERE id = ${params.assessmentId} FOR UPDATE
    `;
    if (locked.length === 0) {
      return false;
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
      return false;
    }
    const response = await tx.response.findFirst({
      where: { id: params.responseId, assessmentId: params.assessmentId },
      select: { assessmentQuestionId: true },
    });
    if (!response) {
      return false;
    }
    const existing = await tx.answerReview.findUnique({
      where: { responseId: params.responseId },
      select: { decision: true, note: true },
    });
    const reviewChanged =
      existing !== null &&
      (existing.decision !== params.decision ||
        (existing.note ?? null) !== (params.note ?? null));
    if (
      reviewChanged &&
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
    return true;
  });
}

export async function sendBackToVendor(
  assessmentId: string,
  tokenDays = 30,
  options: { requireUsableToken?: boolean } = {},
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "assessments" WHERE id = ${assessmentId} FOR UPDATE
    `;
    if (locked.length === 0) {
      return false;
    }
    const assessment = await tx.assessment.findFirst({
      where: {
        id: assessmentId,
        status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
      },
      select: { vendorId: true, accessToken: true },
    });
    if (!assessment) {
      return false;
    }
    if (
      options.requireUsableToken &&
      decryptAccessToken(assessment.accessToken) === null
    ) {
      return false;
    }
    const updated = await tx.assessment.updateMany({
      where: {
        id: assessmentId,
        status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
      },
      data: {
        status: "IN_PROGRESS",
        tokenExpiresAt: expiryFromNow(tokenDays),
        completedAt: null,
      },
    });
    if (updated.count === 0) {
      return false;
    }
    await refreshVendorScore(tx, assessment.vendorId);
    return true;
  });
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
): Promise<{ ok: boolean; missing: number }> {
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
      return { ok: false, missing: 0 };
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
