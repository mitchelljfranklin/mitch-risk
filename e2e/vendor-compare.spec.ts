import { expect, test } from "@playwright/test";

import {
  saveResponsesForInternalUse,
  sendAssessment,
  createAssessment,
} from "@/lib/db/assessments";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";

import { signInAsAdmin } from "./helpers";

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

test("compares questions across assessment snapshots by source question", async ({
  page,
}) => {
  const name = `E2E Compare ${Date.now()}`;
  const template = await createTemplate({ name, description: "" });
  const section = await addSection(template.id, "Access");
  await addQuestion(
    section.id,
    buildQuestion({
      text: "Enforce MFA?",
      type: "YES_NO",
      expectedAnswer: "YES",
    }),
  );
  await addQuestion(
    section.id,
    buildQuestion({
      text: "Logging status",
      type: "FREE_TEXT",
      expectedAnswer: "Enabled",
    }),
  );
  await publishTemplate(template.id);

  const vendor = await createVendor({
    name: `${name} Vendor`,
    contactName: "",
    contactEmail: "vendor-compare@example.test",
    tier: "",
    website: "",
    notes: "",
  });

  try {
    const leftAssessment = await createAssessment(vendor.id, {
      title: `${name} Left`,
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const rightAssessment = await createAssessment(vendor.id, {
      title: `${name} Right`,
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const leftToken = (await sendAssessment(leftAssessment.id)).accessToken;
    const rightToken = (await sendAssessment(rightAssessment.id)).accessToken;

    const leftQuestions = await prisma.assessmentQuestion.findMany({
      where: { assessmentId: leftAssessment.id },
      orderBy: { order: "asc" },
    });
    const rightQuestions = await prisma.assessmentQuestion.findMany({
      where: { assessmentId: rightAssessment.id },
      orderBy: { order: "asc" },
    });
    if (leftQuestions.length !== 2 || rightQuestions.length !== 2) {
      throw new Error("Compare fixture questions missing");
    }

    await saveResponsesForInternalUse(leftToken, [
      {
        assessmentQuestionId: leftQuestions[0]!.id,
        value: "YES",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: leftQuestions[1]!.id,
        value: "Enabled",
        isNotApplicable: false,
      },
    ]);
    await saveResponsesForInternalUse(rightToken, [
      {
        assessmentQuestionId: rightQuestions[0]!.id,
        value: "NO",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: rightQuestions[1]!.id,
        value: "Disabled",
        isNotApplicable: false,
      },
    ]);

    await signInAsAdmin(page);
    await page.goto(
      `/vendors/${vendor.id}/compare?left=${leftAssessment.id}&right=${rightAssessment.id}`,
    );

    const mfaRow = page.locator("tbody tr").filter({ hasText: "Enforce MFA?" });
    await expect(mfaRow).toHaveCount(1);
    await expect(mfaRow).toContainText("YES");
    await expect(mfaRow).toContainText("NO");

    const loggingRow = page
      .locator("tbody tr")
      .filter({ hasText: "Logging status" });
    await expect(loggingRow).toHaveCount(1);
    await expect(loggingRow).toContainText("Enabled");
    await expect(loggingRow).toContainText("Disabled");
  } finally {
    await deleteVendor(vendor.id);
    await prisma.template.deleteMany({ where: { id: template.id } });
    await prisma.$disconnect();
  }
});
