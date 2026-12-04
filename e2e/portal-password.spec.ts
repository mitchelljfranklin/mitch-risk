import { expect, test } from "@playwright/test";

import {
  createAssessment,
  saveResponses,
  sendAssessment,
  submitAssessment,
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

const PORTAL_PASSWORD = "e2e-portal-password";
const TITLE_PREFIX = `E2E Portal Password ${Date.now()}`;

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

let vendorId = "";
let templateId = "";
let openToken = "";
let submittedToken = "";

test.beforeAll(async () => {
  const fixture = await createPasswordFixture();
  openToken = fixture.openToken;
  submittedToken = fixture.submittedToken;
});

test.afterAll(async () => {
  if (vendorId) {
    await deleteVendor(vendorId);
  }
  if (templateId) {
    await prisma.template.deleteMany({ where: { id: templateId } });
  }
  await prisma.$disconnect();
});

async function createPasswordFixture(): Promise<{
  openToken: string;
  submittedToken: string;
}> {
  const template = await createTemplate({
    name: TITLE_PREFIX,
    description: "",
  });
  templateId = template.id;
  const section = await addSection(template.id, "General");
  await addQuestion(
    section.id,
    buildQuestion({
      text: "Do you enforce MFA?",
      type: "YES_NO",
      expectedAnswer: "YES",
    }),
  );
  await addQuestion(
    section.id,
    buildQuestion({ text: "Describe your access policy", type: "FREE_TEXT" }),
  );
  await publishTemplate(template.id);

  const vendor = await createVendor({
    name: `${TITLE_PREFIX} Vendor`,
    contactName: "",
    contactEmail: "portal-password@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  vendorId = vendor.id;

  const openAssessment = await createAssessment(vendor.id, {
    title: `${TITLE_PREFIX} Open`,
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  await sendAssessment(openAssessment.id, PORTAL_PASSWORD);
  const openRecord = await prisma.assessment.findUniqueOrThrow({
    where: { id: openAssessment.id },
    select: { accessToken: true },
  });
  const openToken = openRecord.accessToken;
  if (!openToken) throw new Error("Open portal token missing.");

  const submittedAssessment = await createAssessment(vendor.id, {
    title: `${TITLE_PREFIX} Submitted`,
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  await sendAssessment(submittedAssessment.id, PORTAL_PASSWORD);
  const submittedRecord = await prisma.assessment.findUniqueOrThrow({
    where: { id: submittedAssessment.id },
    select: { accessToken: true },
  });
  const submittedToken = submittedRecord.accessToken;
  if (!submittedToken) throw new Error("Submitted portal token missing.");

  const questions = await prisma.assessmentQuestion.findMany({
    where: { assessmentId: submittedAssessment.id },
    select: { id: true, type: true },
  });
  await saveResponses(
    submittedToken,
    questions.map((question) => ({
      assessmentQuestionId: question.id,
      value: question.type === "YES_NO" ? "YES" : "E2E submitted answer",
      isNotApplicable: false,
    })),
  );
  await submitAssessment(submittedToken);

  return { openToken, submittedToken };
}

test.describe("portal password gate", () => {
  test("requires the password before opening an assessment", async ({
    page,
  }) => {
    await page.goto(`/portal/${openToken}`);
    await expect(
      page.getByRole("heading", { name: "Password required" }),
    ).toBeVisible();

    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Incorrect password.")).toBeVisible();

    await page.getByLabel("Password").fill(PORTAL_PASSWORD);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Do you enforce MFA?")).toBeVisible({
      timeout: 15_000,
    });
  });

  test("requires the password before showing a submitted assessment", async ({
    page,
  }) => {
    await page.goto(`/portal/${submittedToken}`);
    await expect(
      page.getByRole("heading", { name: "Password required" }),
    ).toBeVisible();
    await expect(page.getByText("E2E submitted answer")).toHaveCount(0);

    await page.getByLabel("Password").fill(PORTAL_PASSWORD);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(
      page.getByText("Your responses have been submitted."),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("E2E submitted answer")).toBeVisible();
  });
});
