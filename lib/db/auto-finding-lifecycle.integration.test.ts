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

const PREFIX = `Auto Finding Lifecycle ${randomUUID()}`;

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

describe("auto-finding lifecycle (integration)", () => {
  it("creates a new OPEN finding when a previously resolved response becomes non-compliant again", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Template`,
      description: "",
    });
    const section = await addSection(template.id, "General");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Control?", type: "YES_NO" }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: `${PREFIX} Vendor`,
      contactName: "",
      contactEmail: "auto-finding@example.test",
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
    const portal = await getAssessmentByToken(accessToken);
    const question = portal?.questions[0];
    if (!question) throw new Error("snapshot question missing");
    const weights: Record<RiskWeight, number> = {
      CRITICAL: 1,
      HIGH: 1,
      MEDIUM: 1,
      LOW: 1,
    };

    await saveResponsesForInternalUse(accessToken, [
      {
        assessmentQuestionId: question.id,
        value: "NO",
        isNotApplicable: false,
      },
    ]);
    await scoreAssessment(assessment.id, { riskWeights: weights });
    const firstFinding = await prisma.finding.findFirstOrThrow({
      where: { assessmentId: assessment.id, status: "OPEN" },
    });
    await prisma.finding.update({
      where: { id: firstFinding.id },
      data: {
        status: "REMEDIATED",
        resolutionNote: "Reviewer accepted the fix",
        resolvedAt: new Date(),
      },
    });

    await scoreAssessment(assessment.id, { riskWeights: weights });
    const afterResolutionRescore = await prisma.finding.findMany({
      where: { assessmentId: assessment.id },
    });
    expect(afterResolutionRescore).toHaveLength(1);
    expect(afterResolutionRescore[0]).toMatchObject({
      id: firstFinding.id,
      status: "REMEDIATED",
      resolutionNote: "Reviewer accepted the fix",
    });

    await saveResponsesForInternalUse(accessToken, [
      {
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    await scoreAssessment(assessment.id, { riskWeights: weights });
    const preserved = await prisma.finding.findMany({
      where: { assessmentId: assessment.id },
    });
    expect(preserved).toHaveLength(1);
    expect(preserved[0]).toMatchObject({
      id: firstFinding.id,
      status: "REMEDIATED",
      resolutionNote: "Reviewer accepted the fix",
    });

    await saveResponsesForInternalUse(accessToken, [
      {
        assessmentQuestionId: question.id,
        value: "NO",
        isNotApplicable: false,
      },
    ]);
    await scoreAssessment(assessment.id, { riskWeights: weights });
    const afterRecurrence = await prisma.finding.findMany({
      where: { assessmentId: assessment.id },
      orderBy: { createdAt: "asc" },
    });
    expect(afterRecurrence).toHaveLength(2);
    expect(
      afterRecurrence.find((item) => item.id === firstFinding.id),
    ).toMatchObject({
      status: "REMEDIATED",
      resolutionNote: "Reviewer accepted the fix",
    });
    const reopenedFinding = afterRecurrence.find(
      (item) => item.id !== firstFinding.id,
    );
    expect(reopenedFinding?.status).toBe("OPEN");
    expect(reopenedFinding?.resolvedAt).toBeNull();

    await saveResponsesForInternalUse(accessToken, [
      {
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    await scoreAssessment(assessment.id, { riskWeights: weights });
    const remaining = await prisma.finding.findMany({
      where: { assessmentId: assessment.id },
    });
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe(firstFinding.id);
  });

  it("enforces at most one OPEN auto-finding per response at the database level", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Unique Template`,
      description: "",
    });
    const section = await addSection(template.id, "General");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Unique Control?", type: "YES_NO" }),
    );
    await publishTemplate(template.id);
    const vendor = await createVendor({
      name: `${PREFIX} Unique Vendor`,
      contactName: "",
      contactEmail: "auto-finding-unique@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: `${PREFIX} Unique Assessment`,
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken } = await sendAssessment(assessment.id);
    const portal = await getAssessmentByToken(accessToken);
    const question = portal?.questions[0];
    if (!question) throw new Error("snapshot question missing");
    await saveResponsesForInternalUse(accessToken, [
      {
        assessmentQuestionId: question.id,
        value: "NO",
        isNotApplicable: false,
      },
    ]);
    await scoreAssessment(assessment.id, {
      riskWeights: { CRITICAL: 1, HIGH: 1, MEDIUM: 1, LOW: 1 },
    });
    const response = await prisma.response.findUniqueOrThrow({
      where: { assessmentQuestionId: question.id },
    });
    const existing = await prisma.finding.findFirstOrThrow({
      where: { responseId: response.id, status: "OPEN" },
    });

    await expect(
      prisma.finding.create({
        data: {
          assessmentId: assessment.id,
          responseId: response.id,
          controlCodes: [],
          severity: "HIGH",
          status: "OPEN",
          title: "Duplicate open",
          description: "Duplicate open",
        },
      }),
    ).rejects.toThrow();
    expect(existing.status).toBe("OPEN");
  });
});
