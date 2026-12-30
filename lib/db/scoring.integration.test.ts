import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createAssessment,
  getAssessmentByToken,
  saveResponsesForInternalUse,
  sendAssessment,
  submitAssessment,
} from "@/lib/db/assessments";
import { sendBackToVendor } from "@/lib/db/collaboration";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { refreshVendorScore, rescoreScoredAssessments } from "@/lib/db/scoring";
import { createVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import {
  completeScoringRescore,
  getScoringRescorePending,
  getScoringSettings,
  updateScoringSettings,
  updateScoringSettingsWithRescoreState,
} from "@/lib/settings";
import { type QuestionInput } from "@/lib/schemas/template";

const VENDOR = "P4 Findings Vendor";
const TEMPLATE = "P4 Findings Template";

function buildQuestion(
  overrides: Partial<QuestionInput> & Pick<QuestionInput, "text" | "type">,
): QuestionInput {
  return {
    helpText: "",
    riskWeight: "MEDIUM",
    required: true,
    options: [],
    expectedAnswer: "",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
    ...overrides,
  };
}

async function cleanup() {
  await prisma.vendor.deleteMany({ where: { name: { startsWith: VENDOR } } });
  await prisma.template.deleteMany({ where: { name: TEMPLATE } });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("scoring and findings (integration)", () => {
  it("generates findings for non-compliant answers and updates vendor score", async () => {
    const control = await prisma.control.findFirst();
    if (!control) {
      throw new Error("no controls seeded");
    }

    const template = await createTemplate({ name: TEMPLATE, description: "" });
    const section = await addSection(template.id, "Access");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Enforce MFA?",
        type: "YES_NO",
        riskWeight: "CRITICAL",
        expectedAnswer: "YES",
        controlIds: [control.id],
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR,
      contactName: "",
      contactEmail: "p4@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "P4 Findings assessment",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    const snapshotQuestion = portal?.questions[0];
    if (!snapshotQuestion) {
      throw new Error("no snapshot question");
    }

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: snapshotQuestion.id,
        value: "NO",
        isNotApplicable: false,
      },
    ]);

    const result = await submitAssessment(token);
    expect(result.ok).toBe(true);

    const findings = await prisma.finding.findMany({
      where: { assessmentId: assessment.id },
    });
    expect(findings.length).toBe(1);
    expect(findings[0].severity).toBe("CRITICAL");
    expect(findings[0].status).toBe("OPEN");
    expect(findings[0].controlCodes).toContain(control.code);
    expect(findings[0].title).toBe("Enforce MFA?");

    const scored = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
      select: { score: true },
    });
    expect(scored.score).toBe(0);

    const updatedVendor = await prisma.vendor.findUniqueOrThrow({
      where: { id: vendor.id },
    });
    expect(updatedVendor.overallScore).toBe(0);
  });

  it("rescores with new weights without changing the assessment activity timestamp", async () => {
    const suffix = Date.now();
    const originalScoring = await getScoringSettings();
    const template = await createTemplate({
      name: `${TEMPLATE} Rescore ${suffix}`,
      description: "",
    });
    let vendorId = "";
    try {
      const section = await addSection(template.id, "General");
      await addQuestion(
        section.id,
        buildQuestion({
          text: "High compliant?",
          type: "YES_NO",
          riskWeight: "HIGH",
          expectedAnswer: "YES",
        }),
      );
      await addQuestion(
        section.id,
        buildQuestion({
          text: "Low non-compliant?",
          type: "YES_NO",
          riskWeight: "LOW",
          expectedAnswer: "YES",
        }),
      );
      await publishTemplate(template.id);
      const vendor = await createVendor({
        name: `${VENDOR} Rescore ${suffix}`,
        contactName: "",
        contactEmail: "p4-rescore@example.test",
        tier: "",
        website: "",
        notes: "",
      });
      vendorId = vendor.id;
      const assessment = await createAssessment(vendor.id, {
        title: "P4 rescore assessment",
        templateId: template.id,
        dueDate: "",
        reviewerId: "",
      });
      const { accessToken: token } = await sendAssessment(assessment.id);
      const portal = await getAssessmentByToken(token);
      if (!portal) throw new Error("portal not found");
      const highQuestion = portal.questions.find(
        (question) => question.text === "High compliant?",
      );
      const lowQuestion = portal.questions.find(
        (question) => question.text === "Low non-compliant?",
      );
      if (!highQuestion || !lowQuestion) throw new Error("questions missing");
      await saveResponsesForInternalUse(token, [
        {
          assessmentQuestionId: highQuestion.id,
          value: "YES",
          isNotApplicable: false,
        },
        {
          assessmentQuestionId: lowQuestion.id,
          value: "NO",
          isNotApplicable: false,
        },
      ]);
      const submitted = await submitAssessment(token);
      expect(submitted.ok).toBe(true);

      const before = await prisma.assessment.findUniqueOrThrow({
        where: { id: assessment.id },
        select: { score: true, updatedAt: true },
      });
      const rescoreWeights = {
        CRITICAL: 10,
        HIGH: 2,
        MEDIUM: 3,
        LOW: 10,
      };
      const rescored = await rescoreScoredAssessments(rescoreWeights, {
        assessmentIds: [assessment.id],
        requireCurrentWeights: false,
      });
      expect(rescored.scoredCount).toBe(1);
      const after = await prisma.assessment.findUniqueOrThrow({
        where: { id: assessment.id },
        select: { score: true, updatedAt: true },
      });
      expect(after.score).toBeCloseTo(2 / 12, 5);
      expect(after.score).not.toBeCloseTo(before.score ?? 0, 5);
      expect(after.updatedAt).toEqual(before.updatedAt);
      const vendorAfter = await prisma.vendor.findUniqueOrThrow({
        where: { id: vendor.id },
        select: { overallScore: true },
      });
      expect(vendorAfter.overallScore).toBeCloseTo(2 / 12, 5);

      const equalWeights = { CRITICAL: 1, HIGH: 1, MEDIUM: 1, LOW: 1 };
      await updateScoringSettings({
        riskWeights: equalWeights,
        ragThresholds: originalScoring.ragThresholds,
      });
      const staleRescore = await rescoreScoredAssessments(rescoreWeights, {
        assessmentIds: [assessment.id],
      });
      expect(staleRescore.scoredCount).toBe(0);
      expect(staleRescore.completed).toBe(false);
      const afterStale = await prisma.assessment.findUniqueOrThrow({
        where: { id: assessment.id },
        select: { score: true },
      });
      expect(afterStale.score).toBeCloseTo(2 / 12, 5);

      const restWeights = { CRITICAL: 10, HIGH: 10, MEDIUM: 3, LOW: 1 };
      const alternateWeights = { CRITICAL: 10, HIGH: 2, MEDIUM: 3, LOW: 10 };
      const saveWeights = async (weights: typeof restWeights) => {
        await updateScoringSettingsWithRescoreState({
          riskWeights: weights,
          ragThresholds: originalScoring.ragThresholds,
        });
        try {
          await rescoreScoredAssessments(weights, {
            assessmentIds: [assessment.id],
          });
          await completeScoringRescore(weights, true);
        } catch (error: unknown) {
          await completeScoringRescore(weights, false).catch(() => undefined);
          throw error;
        }
      };
      await Promise.all([
        saveWeights(restWeights),
        saveWeights(alternateWeights),
      ]);
      const finalSettings = await getScoringSettings();
      const finalAssessment = await prisma.assessment.findUniqueOrThrow({
        where: { id: assessment.id },
        select: { score: true },
      });
      const finalWeights = finalSettings.riskWeights;
      expect(finalAssessment.score).toBeCloseTo(
        finalWeights.HIGH / (finalWeights.HIGH + finalWeights.LOW),
        5,
      );
      await expect(getScoringRescorePending()).resolves.toEqual(
        expect.any(Boolean),
      );
    } finally {
      await updateScoringSettings(originalScoring);
      if (vendorId) {
        await prisma.vendor.deleteMany({ where: { id: vendorId } });
      }
      await prisma.template.deleteMany({ where: { id: template.id } });
    }
  });

  it("uses the latest completed assessment score and timestamp for the vendor", async () => {
    const vendor = await createVendor({
      name: `${VENDOR} Latest`,
      contactName: "",
      contactEmail: "p4-latest@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    try {
      const created = await prisma.assessment.createManyAndReturn({
        data: [
          {
            vendorId: vendor.id,
            title: "Older completed",
            status: "COMPLETED",
            score: 0.4,
            submittedAt: new Date("2026-01-02T00:00:00Z"),
            completedAt: new Date("2026-01-03T00:00:00Z"),
          },
          {
            vendorId: vendor.id,
            title: "Latest submitted",
            status: "SUBMITTED",
            score: 0.9,
            submittedAt: new Date("2026-03-02T00:00:00Z"),
            completedAt: null,
          },
          {
            vendorId: vendor.id,
            title: "Missing score",
            status: "COMPLETED",
            score: null,
            submittedAt: new Date("2026-05-02T00:00:00Z"),
            completedAt: new Date("2026-05-03T00:00:00Z"),
          },
          {
            vendorId: vendor.id,
            title: "In flight",
            status: "IN_PROGRESS",
            score: 0.1,
            submittedAt: new Date("2026-04-02T00:00:00Z"),
          },
        ],
      });

      await prisma.$transaction((tx) => refreshVendorScore(tx, vendor.id));

      const refreshed = await prisma.vendor.findUniqueOrThrow({
        where: { id: vendor.id },
        select: { overallScore: true, lastAssessedAt: true },
      });
      expect(refreshed.overallScore).toBe(0.9);
      expect(refreshed.lastAssessedAt).toEqual(
        new Date("2026-03-02T00:00:00Z"),
      );

      const submitted = created.find(
        (assessment) => assessment.title === "Latest submitted",
      );
      if (!submitted) throw new Error("submitted assessment missing");
      await sendBackToVendor(submitted.id);

      const afterSendBack = await prisma.vendor.findUniqueOrThrow({
        where: { id: vendor.id },
        select: { overallScore: true, lastAssessedAt: true },
      });
      expect(afterSendBack.overallScore).toBe(0.4);
      expect(afterSendBack.lastAssessedAt).toEqual(
        new Date("2026-01-02T00:00:00Z"),
      );

      await prisma.assessment.deleteMany({
        where: {
          vendorId: vendor.id,
          status: { in: ["SUBMITTED", "UNDER_REVIEW", "COMPLETED"] },
        },
      });
      await prisma.$transaction((tx) => refreshVendorScore(tx, vendor.id));
      const cleared = await prisma.vendor.findUniqueOrThrow({
        where: { id: vendor.id },
        select: { overallScore: true, lastAssessedAt: true },
      });
      expect(cleared.overallScore).toBeNull();
      expect(cleared.lastAssessedAt).toBeNull();
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });
});
