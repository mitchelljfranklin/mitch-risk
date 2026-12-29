import { prisma } from "@/lib/prisma";
import { hasStoredAnswer } from "@/lib/assessment-review";
import { expiryFromNow } from "@/lib/tokens";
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

export async function sendBackToVendor(
  assessmentId: string,
  tokenDays = 30,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const assessment = await tx.assessment.findFirst({
      where: {
        id: assessmentId,
        status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
      },
      select: { vendorId: true },
    });
    if (!assessment) {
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
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: { status: true },
  });
  if (
    !assessment ||
    (assessment.status !== "SUBMITTED" && assessment.status !== "UNDER_REVIEW")
  ) {
    return { ok: false, missing: 0 };
  }

  const responses = await prisma.response.findMany({
    where: { assessmentId },
    include: { review: true },
  });

  const savedResponses = responses.filter(
    (response) => !response.isNotApplicable && hasStoredAnswer(response.value),
  );
  if (
    responses.length === 0 ||
    (savedResponses.length === 0 &&
      responses.some((response) => !response.isNotApplicable))
  ) {
    return { ok: false, missing: 0 };
  }
  const unreviewed = savedResponses.filter(
    (response) => !response.review || response.review.decision !== "APPROVED",
  ).length;

  if (unreviewed > 0) {
    return { ok: false, missing: unreviewed };
  }

  const result = await prisma.assessment.updateMany({
    where: { id: assessmentId, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } },
    data: { status: "COMPLETED", completedAt: new Date() },
  });

  return { ok: result.count > 0, missing: 0 };
}
