import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import {
  createAssessment,
  getAssessmentByToken,
  sendAssessment,
} from "@/lib/db/assessments";
import {
  addQuestion,
  addSection,
  createNewVersion,
  createTemplate,
  deleteQuestion,
  deleteSection,
  duplicateTemplate,
  getTemplateForBuilder,
  publishTemplate,
} from "@/lib/db/templates";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";

const PREFIX = `Conditional Cleanup ${randomUUID()}`;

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

describe("conditional logic reference cleanup (integration)", () => {
  it("removes dangling rules when deleting a referenced question", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Delete Question`,
      description: "",
    });
    const section = await addSection(template.id, "General");
    const gate = await addQuestion(
      section.id,
      buildQuestion({ text: "Gate?", type: "YES_NO" }),
    );
    const dependent = await addQuestion(
      section.id,
      buildQuestion({
        text: "Dependent?",
        type: "FREE_TEXT",
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: gate.id, operator: "equals", value: "YES" }],
        },
      }),
    );

    await deleteQuestion(gate.id);

    const updated = await prisma.question.findUniqueOrThrow({
      where: { id: dependent.id },
      select: { conditionalLogic: true },
    });
    expect(updated.conditionalLogic).toBeNull();
  });

  it("removes dangling rules when deleting a section that contains controllers", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Delete Section`,
      description: "",
    });
    const sectionA = await addSection(template.id, "A");
    const sectionB = await addSection(template.id, "B");
    const gate = await addQuestion(
      sectionA.id,
      buildQuestion({ text: "Gate?", type: "YES_NO" }),
    );
    const dependent = await addQuestion(
      sectionB.id,
      buildQuestion({
        text: "Dependent?",
        type: "FREE_TEXT",
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: gate.id, operator: "equals", value: "YES" }],
        },
      }),
    );

    await deleteSection(sectionA.id);

    const updated = await prisma.question.findUniqueOrThrow({
      where: { id: dependent.id },
      select: { conditionalLogic: true },
    });
    expect(updated.conditionalLogic).toBeNull();
  });

  it("drops stale rules in duplicate, new-version, and sent-assessment snapshots", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Stale Clone`,
      description: "",
    });
    const section = await addSection(template.id, "General");
    const gate = await addQuestion(
      section.id,
      buildQuestion({ text: "Gate?", type: "YES_NO" }),
    );
    const dependent = await addQuestion(
      section.id,
      buildQuestion({
        text: "Dependent?",
        type: "FREE_TEXT",
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: gate.id, operator: "equals", value: "YES" }],
        },
      }),
    );
    await prisma.question.update({
      where: { id: dependent.id },
      data: {
        conditionalLogic: {
          match: "all",
          rules: [
            {
              questionId: "missing-question-id",
              operator: "equals",
              value: "YES",
            },
          ],
        },
      },
    });
    await publishTemplate(template.id);

    const duplicateId = await duplicateTemplate(template.id);
    const duplicate = await getTemplateForBuilder(duplicateId);
    const duplicateDependent = duplicate?.sections
      .flatMap((entry) => entry.questions)
      .find((question) => question.text === "Dependent?");
    expect(duplicateDependent?.conditionalLogic).toBeNull();

    const newVersionId = await createNewVersion(template.id);
    const newVersion = await getTemplateForBuilder(newVersionId);
    const newVersionDependent = newVersion?.sections
      .flatMap((entry) => entry.questions)
      .find((question) => question.text === "Dependent?");
    expect(newVersionDependent?.conditionalLogic).toBeNull();

    const vendor = await createVendor({
      name: `${PREFIX} Vendor`,
      contactName: "",
      contactEmail: "stale-logic@example.test",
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
    const snapshotDependent = portal?.questions.find(
      (question) => question.text === "Dependent?",
    );
    expect(snapshotDependent?.conditionalLogic).toBeNull();
  });
});
