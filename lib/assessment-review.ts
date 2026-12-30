import { type RiskWeight } from "../prisma/generated/prisma/client";
import {
  computeQuestionVisibility,
  toPortalAnswerValue,
  type PortalAnswers,
} from "@/lib/portal";

export const REVIEW_FILTERS = [
  "all",
  "pending",
  "approved",
  "clarification",
  "unanswered",
] as const;

export type ReviewFilter = (typeof REVIEW_FILTERS)[number];

export function isReviewFilter(
  value: string | undefined,
): value is ReviewFilter {
  return (
    typeof value === "string" &&
    (REVIEW_FILTERS as readonly string[]).includes(value)
  );
}

export type ReviewCounts = {
  total: number;
  approved: number;
  clarification: number;
  pending: number;
  unanswered: number;
  notApplicable: number;
};

export type ReviewQuestionInput = {
  id: string;
  sectionTitle: string;
  riskWeight: RiskWeight;
  conditionalLogic?: unknown;
};

export type ReviewCountQuestionInput = {
  id: string;
  conditionalLogic?: unknown;
};

export type ReviewResponseState = {
  value: unknown;
  isNotApplicable: boolean;
  isCompliant: boolean | null;
  review: { decision: string } | null;
};

export type ReviewResponseInput = ReviewResponseState & {
  assessmentQuestionId: string;
};

export function hasStoredAnswer(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function buildReviewAnswers(
  responses: readonly ReviewResponseInput[],
): PortalAnswers {
  const answers: PortalAnswers = {};
  for (const response of responses) {
    answers[response.assessmentQuestionId] = {
      value: toPortalAnswerValue(response.value),
      isNotApplicable: response.isNotApplicable,
    };
  }
  return answers;
}

export function computeReviewCounts(
  questions: readonly ReviewCountQuestionInput[],
  responses: readonly ReviewResponseInput[],
): ReviewCounts {
  const responseByQuestion = new Map(
    responses.map((response) => [response.assessmentQuestionId, response]),
  );
  const visibility = computeQuestionVisibility(
    questions,
    buildReviewAnswers(responses),
  );
  const counts: ReviewCounts = {
    total: 0,
    approved: 0,
    clarification: 0,
    pending: 0,
    unanswered: 0,
    notApplicable: 0,
  };

  for (const question of questions) {
    if (visibility.get(question.id) === false) {
      continue;
    }
    const response = responseByQuestion.get(question.id);
    if (response?.isNotApplicable) {
      counts.notApplicable += 1;
      continue;
    }
    counts.total += 1;
    if (!response || !hasStoredAnswer(response.value)) {
      counts.unanswered += 1;
      continue;
    }
    if (response.review?.decision === "APPROVED") {
      counts.approved += 1;
    } else if (response.review?.decision === "CLARIFICATION_REQUESTED") {
      counts.clarification += 1;
    } else {
      counts.pending += 1;
    }
  }

  return counts;
}

export function matchesReviewFilter(
  response: ReviewResponseState | undefined,
  filter: ReviewFilter,
): boolean {
  if (filter === "all") return true;
  if (!response) return filter === "unanswered";
  if (response.isNotApplicable) return false;
  if (filter === "unanswered") return !hasStoredAnswer(response.value);
  if (!hasStoredAnswer(response.value)) return false;
  if (filter === "approved") return response.review?.decision === "APPROVED";
  if (filter === "clarification") {
    return response.review?.decision === "CLARIFICATION_REQUESTED";
  }
  return (
    response.review?.decision !== "APPROVED" &&
    response.review?.decision !== "CLARIFICATION_REQUESTED"
  );
}

export type SectionScore = {
  sectionTitle: string;
  score: number | null;
  questionCount: number;
};

export function computeSectionScores(
  questions: readonly ReviewQuestionInput[],
  responses: readonly ReviewResponseInput[],
  riskWeights: Record<RiskWeight, number>,
): SectionScore[] {
  const responseByQuestion = new Map(
    responses.map((response) => [response.assessmentQuestionId, response]),
  );
  const visibility = computeQuestionVisibility(
    questions,
    buildReviewAnswers(responses),
  );
  const bySection = new Map<
    string,
    { compliantWeight: number; totalWeight: number; questionCount: number }
  >();

  for (const question of questions) {
    if (visibility.get(question.id) === false) {
      continue;
    }
    const entry = bySection.get(question.sectionTitle) ?? {
      compliantWeight: 0,
      totalWeight: 0,
      questionCount: 0,
    };
    entry.questionCount += 1;
    const response = responseByQuestion.get(question.id);
    if (
      !response ||
      response.isNotApplicable ||
      response.isCompliant === null ||
      !hasStoredAnswer(response.value)
    ) {
      bySection.set(question.sectionTitle, entry);
      continue;
    }
    const weight = riskWeights[question.riskWeight] ?? 0;
    if (weight > 0) {
      entry.totalWeight += weight;
      if (response.isCompliant) {
        entry.compliantWeight += weight;
      }
    }
    bySection.set(question.sectionTitle, entry);
  }

  return [...bySection.entries()].map(([sectionTitle, entry]) => ({
    sectionTitle,
    score:
      entry.totalWeight > 0 ? entry.compliantWeight / entry.totalWeight : null,
    questionCount: entry.questionCount,
  }));
}
