import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { AUTOMATED_FINDING_DESCRIPTION } from "@/lib/schemas/findings";
import { retryPendingScoringRescore } from "@/lib/scoring-recovery";
import {
  getScoringRescorePending,
  getScoringSettings,
  setScoringRescorePending,
  updateScoringSettings,
} from "@/lib/settings";

const PREFIX = `Scoring Recovery ${randomUUID()}`;
let originalPending = false;

async function cleanup() {
  await prisma.vendor.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
}

beforeAll(async () => {
  await cleanup();
  originalPending = await getScoringRescorePending();
});

afterAll(async () => {
  await cleanup();
  await setScoringRescorePending(originalPending);
  await prisma.$disconnect();
});

describe("pending scoring rescore recovery (integration)", () => {
  it("stops rescoring and leaves pending set when the lease guard aborts", async () => {
    const pendingBeforeTest = await getScoringRescorePending();
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Aborted Vendor`,
        contactEmail: "scoring-recovery-aborted@example.test",
      },
    });
    try {
      const assessment = await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: `${PREFIX} Aborted Assessment`,
          status: "COMPLETED",
          score: 0.9,
          submittedAt: new Date("2026-01-02T00:00:00.000Z"),
          completedAt: new Date("2026-01-02T00:00:00.000Z"),
        },
      });
      await setScoringRescorePending(true);

      await expect(
        retryPendingScoringRescore({ shouldContinue: () => false }),
      ).resolves.toEqual({ status: "aborted" });
      expect(await getScoringRescorePending()).toBe(true);
      const unchanged = await prisma.assessment.findUniqueOrThrow({
        where: { id: assessment.id },
        select: { score: true },
      });
      expect(unchanged.score).toBe(0.9);
    } finally {
      await setScoringRescorePending(pendingBeforeTest);
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });

  it("backfills stale hidden-question scoring and preserves closed auto-findings", async () => {
    const originalScoring = await getScoringSettings();
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Vendor`,
        contactEmail: "scoring-recovery@example.test",
      },
    });
    try {
      const assessment = await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: `${PREFIX} Assessment`,
          status: "COMPLETED",
          score: 0.5,
          submittedAt: new Date("2026-01-02T00:00:00.000Z"),
          completedAt: new Date("2026-01-02T00:00:00.000Z"),
        },
      });
      await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: `${PREFIX} Untouched Assessment`,
          status: "COMPLETED",
          score: 0.75,
          submittedAt: new Date("2026-01-03T00:00:00.000Z"),
          completedAt: new Date("2026-01-03T00:00:00.000Z"),
        },
      });
      const visibleQuestion = await prisma.assessmentQuestion.create({
        data: {
          assessmentId: assessment.id,
          sectionTitle: "General",
          text: "Visible non-compliant?",
          type: "YES_NO",
          riskWeight: "HIGH",
          required: true,
          expectedAnswer: "YES",
          options: [],
          conditionalLogic: { match: "all", rules: [] },
          controlIds: [],
          order: 1,
        },
      });
      const hiddenQuestion = await prisma.assessmentQuestion.create({
        data: {
          assessmentId: assessment.id,
          sectionTitle: "General",
          text: "Hidden conditional question",
          type: "YES_NO",
          riskWeight: "CRITICAL",
          required: true,
          expectedAnswer: "YES",
          options: [],
          conditionalLogic: {
            match: "all",
            rules: [
              {
                questionId: visibleQuestion.id,
                operator: "equals",
                value: "YES",
              },
            ],
          },
          controlIds: [],
          order: 2,
        },
      });
      const visibleResponse = await prisma.response.create({
        data: {
          assessmentId: assessment.id,
          assessmentQuestionId: visibleQuestion.id,
          value: "NO",
          isNotApplicable: false,
          isCompliant: false,
          weightedScore: 0,
          maxScore: 6,
        },
      });
      const hiddenResponse = await prisma.response.create({
        data: {
          assessmentId: assessment.id,
          assessmentQuestionId: hiddenQuestion.id,
          value: "NO",
          isNotApplicable: false,
          isCompliant: false,
          weightedScore: 0,
          maxScore: 10,
        },
      });
      await prisma.finding.create({
        data: {
          assessmentId: assessment.id,
          responseId: hiddenResponse.id,
          controlCodes: [],
          severity: "CRITICAL",
          status: "REMEDIATED",
          title: "Hidden conditional question",
          description: AUTOMATED_FINDING_DESCRIPTION,
          resolutionNote: "Historical reviewer decision",
          resolvedAt: new Date("2026-01-03T00:00:00.000Z"),
        },
      });
      await prisma.finding.create({
        data: {
          assessmentId: assessment.id,
          responseId: hiddenResponse.id,
          controlCodes: [],
          severity: "CRITICAL",
          status: "OPEN",
          title: "Stale open hidden finding",
          description: AUTOMATED_FINDING_DESCRIPTION,
        },
      });
      await setScoringRescorePending(true);

      const result = await retryPendingScoringRescore({
        assessmentIds: [assessment.id],
      });

      expect(result).toEqual({
        status: "retried",
        rescoredAssessments: 1,
        pending: true,
      });
      expect(await getScoringRescorePending()).toBe(true);
      const rescoredAssessment = await prisma.assessment.findUniqueOrThrow({
        where: { id: assessment.id },
        select: { score: true },
      });
      expect(rescoredAssessment.score).toBe(0);
      const rescoredHiddenResponse = await prisma.response.findUniqueOrThrow({
        where: { id: hiddenResponse.id },
      });
      expect(rescoredHiddenResponse.isCompliant).toBeNull();
      expect(rescoredHiddenResponse.weightedScore).toBe(0);
      expect(rescoredHiddenResponse.maxScore).toBe(0);
      const findings = await prisma.finding.findMany({
        where: { assessmentId: assessment.id },
        orderBy: { createdAt: "asc" },
      });
      const closedHiddenFindings = findings.filter(
        (finding) =>
          finding.responseId === hiddenResponse.id &&
          finding.status === "REMEDIATED",
      );
      expect(closedHiddenFindings).toHaveLength(1);
      expect(closedHiddenFindings[0]).toMatchObject({
        title: "Hidden conditional question",
        resolutionNote: "Historical reviewer decision",
      });
      expect(
        findings.some(
          (finding) =>
            finding.responseId === hiddenResponse.id &&
            finding.status === "OPEN",
        ),
      ).toBe(false);
      expect(
        findings.some(
          (finding) =>
            finding.responseId === visibleResponse.id &&
            finding.status === "OPEN" &&
            finding.title === "Visible non-compliant?",
        ),
      ).toBe(true);
    } finally {
      await updateScoringSettings(originalScoring);
      await setScoringRescorePending(originalPending);
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });
});
