import { describe, expect, it } from "vitest";

import {
  computeReviewCounts,
  computeSectionScores,
  matchesReviewFilter,
  type ReviewResponseInput,
} from "@/lib/assessment-review";

const questions = [
  { id: "q1", sectionTitle: "General", riskWeight: "CRITICAL" as const },
  { id: "q2", sectionTitle: "General", riskWeight: "HIGH" as const },
  { id: "q3", sectionTitle: "Access", riskWeight: "MEDIUM" as const },
  { id: "q4", sectionTitle: "Access", riskWeight: "LOW" as const },
  { id: "q5", sectionTitle: "Access", riskWeight: "LOW" as const },
];

const responses: ReviewResponseInput[] = [
  {
    assessmentQuestionId: "q1",
    value: "YES",
    isNotApplicable: false,
    isCompliant: true,
    review: { decision: "APPROVED" },
  },
  {
    assessmentQuestionId: "q2",
    value: "NO",
    isNotApplicable: false,
    isCompliant: false,
    review: { decision: "CLARIFICATION_REQUESTED" },
  },
  {
    assessmentQuestionId: "q3",
    value: "YES",
    isNotApplicable: false,
    isCompliant: true,
    review: null,
  },
  {
    assessmentQuestionId: "q4",
    value: null,
    isNotApplicable: true,
    isCompliant: null,
    review: null,
  },
];

describe("assessment review totals", () => {
  it("includes unanswered questions and excludes N/A from the total", () => {
    expect(computeReviewCounts(questions, responses)).toEqual({
      total: 4,
      approved: 1,
      clarification: 1,
      pending: 1,
      unanswered: 1,
      notApplicable: 1,
    });
  });

  it("matches each review filter including unanswered", () => {
    expect(matchesReviewFilter(undefined, "all")).toBe(true);
    expect(matchesReviewFilter(undefined, "unanswered")).toBe(true);
    expect(matchesReviewFilter(undefined, "pending")).toBe(false);
    expect(matchesReviewFilter(responses[0], "approved")).toBe(true);
    expect(matchesReviewFilter(responses[1], "clarification")).toBe(true);
    expect(matchesReviewFilter(responses[2], "pending")).toBe(true);
    expect(matchesReviewFilter(responses[2], "approved")).toBe(false);
    expect(matchesReviewFilter(responses[3], "all")).toBe(true);
    expect(matchesReviewFilter(responses[3], "pending")).toBe(false);
  });

  it("computes weighted section scores and skips unscorable or blank answers", () => {
    const sections = computeSectionScores(questions, responses, {
      CRITICAL: 10,
      HIGH: 6,
      MEDIUM: 3,
      LOW: 1,
    });
    expect(sections).toEqual([
      { sectionTitle: "General", score: 10 / 16, questionCount: 2 },
      { sectionTitle: "Access", score: 1, questionCount: 3 },
    ]);
  });
});
