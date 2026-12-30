import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import {
  createAssessment,
  getAssessmentByToken,
  saveResponsesForInternalUse,
  sendAssessment,
} from "@/lib/db/assessments";
import { scoreAssessment } from "@/lib/db/scoring";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";
import { type RiskWeight } from "../../prisma/generated/prisma/client";

const PREFIX = `Hidden Scoring Test ${randomUUID()}`;

function buildQuestion(
  overrides: Partial<QuestionInput> & Pick<QuestionInput, "text" | "type">,
): QuestionInput {
  return {
    helpText: "",
    riskWeight: "HIGH",
    required: true,
    options: [],
    expectedAnswer: "YES",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
    ...overrides,
  };
}

async function cleanup() {
  const vendors = await prisma.vendor.findMany({
    where: { name: { startsWith: PREFIX } },
    select: { id: true },
  });
  for (const vendor of vendors) {
    await deleteVendor(vendor.id);
  }
  await prisma.template.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("conditional hidden question scoring (integration)", () => {
  it("excludes hidden answers from score and findings and restores them when visible", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Template`,
      description: "",
    });
    const section = await addSection(template.id, "General");
    const firstQuestion = await addQuestion(
      section.id,
      buildQuestion({ text: "First control?", type: "YES_NO" }),
    );
    const conditionalQuestion = await addQuestion(
      section.id,
      buildQuestion({
        text: "Conditional control?",
        type: "YES_NO",
        conditionalLogic: {
          match: "all",
          rules: [
            {
              questionId: firstQuestion.id,
              operator: "equals",
              value: "YES",
            },
          ],
        },
      }),
    );
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Cascaded control?",
        type: "YES_NO",
        conditionalLogic: {
          match: "all",
          rules: [
            {
              questionId: conditionalQuestion.id,
              operator: "equals",
              value: "NO",
            },
          ],
        },
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: `${PREFIX} Vendor`,
      contactName: "",
      contactEmail: "hidden-scoring@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: `${PREFIX} Assessment`,
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken } = await sendAssessment(assessment.id);
    const snapshot = await getAssessmentByToken(accessToken);
    const firstSnapshot = snapshot?.questions.find(
      (question) => question.text === "First control?",
    );
    const conditionalSnapshot = snapshot?.questions.find(
      (question) => question.text === "Conditional control?",
    );
    const cascadedSnapshot = snapshot?.questions.find(
      (question) => question.text === "Cascaded control?",
    );
    if (!firstSnapshot || !conditionalSnapshot || !cascadedSnapshot) {
      throw new Error("snapshot questions missing");
    }

    await saveResponsesForInternalUse(accessToken, [
      {
        assessmentQuestionId: firstSnapshot.id,
        value: "YES",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: conditionalSnapshot.id,
        value: "NO",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: cascadedSnapshot.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);

    const weights: Record<RiskWeight, number> = {
      CRITICAL: 1,
      HIGH: 1,
      MEDIUM: 1,
      LOW: 1,
    };

    await saveResponsesForInternalUse(accessToken, [
      {
        assessmentQuestionId: firstSnapshot.id,
        value: "NO",
        isNotApplicable: false,
      },
    ]);
    await scoreAssessment(assessment.id, { riskWeights: weights });

    const hiddenResponses = await prisma.response.findMany({
      where: { assessmentId: assessment.id },
    });
    const hiddenFirst = hiddenResponses.find(
      (response) => response.assessmentQuestionId === firstSnapshot.id,
    );
    const hiddenConditional = hiddenResponses.find(
      (response) => response.assessmentQuestionId === conditionalSnapshot.id,
    );
    const hiddenCascaded = hiddenResponses.find(
      (response) => response.assessmentQuestionId === cascadedSnapshot.id,
    );
    expect(hiddenFirst?.isCompliant).toBe(false);
    expect(hiddenConditional?.isCompliant).toBeNull();
    expect(hiddenConditional?.weightedScore).toBe(0);
    expect(hiddenConditional?.maxScore).toBe(0);
    expect(hiddenCascaded?.isCompliant).toBeNull();
    expect(hiddenCascaded?.weightedScore).toBe(0);
    expect(hiddenCascaded?.maxScore).toBe(0);
    const hiddenFindings = await prisma.finding.findMany({
      where: { assessmentId: assessment.id },
    });
    expect(hiddenFindings).toHaveLength(1);
    expect(hiddenFindings[0]?.title).toBe("First control?");

    await saveResponsesForInternalUse(accessToken, [
      {
        assessmentQuestionId: firstSnapshot.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    await scoreAssessment(assessment.id, { riskWeights: weights });

    const assessed = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
      select: { score: true },
    });
    expect(assessed.score).toBeCloseTo(2 / 3, 5);
    const visibleConditional = await prisma.response.findUniqueOrThrow({
      where: { assessmentQuestionId: conditionalSnapshot.id },
    });
    expect(visibleConditional.isCompliant).toBe(false);
    const visibleCascaded = await prisma.response.findUniqueOrThrow({
      where: { assessmentQuestionId: cascadedSnapshot.id },
    });
    expect(visibleCascaded.isCompliant).toBe(true);
    const visibleFindings = await prisma.finding.findMany({
      where: { assessmentId: assessment.id },
    });
    expect(visibleFindings).toHaveLength(1);
    expect(visibleFindings[0]?.title).toBe("Conditional control?");
  });
});
