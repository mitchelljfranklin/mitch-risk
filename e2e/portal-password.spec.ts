import { expect, test } from "@playwright/test";

import {
  createAssessment,
  saveResponsesForInternalUse,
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
let openAssessmentId = "";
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
  await addQuestion(
    section.id,
    buildQuestion({
      text: "Upload a supporting policy",
      type: "FILE_UPLOAD",
      required: false,
    }),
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
  openAssessmentId = openAssessment.id;
  const { accessToken: openToken } = await sendAssessment(
    openAssessment.id,
    PORTAL_PASSWORD,
  );

  const submittedAssessment = await createAssessment(vendor.id, {
    title: `${TITLE_PREFIX} Submitted`,
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  const { accessToken: submittedToken } = await sendAssessment(
    submittedAssessment.id,
    PORTAL_PASSWORD,
  );

  const questions = await prisma.assessmentQuestion.findMany({
    where: { assessmentId: submittedAssessment.id },
    select: { id: true, type: true },
  });
  await saveResponsesForInternalUse(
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

  test("allows evidence upload and file access after unlocking", async ({
    page,
  }) => {
    const fileName = `portal-password-evidence-${Date.now()}.pdf`;
    await page.goto(`/portal/${openToken}`);
    await page.getByLabel("Password").fill(PORTAL_PASSWORD);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Do you enforce MFA?")).toBeVisible({
      timeout: 15_000,
    });

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: fileName,
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\nportal password evidence\n"),
    });
    await expect(page.getByText(`Uploaded: ${fileName}`)).toBeVisible({
      timeout: 15_000,
    });

    const evidence = await prisma.evidence.findFirst({
      where: { assessmentId: openAssessmentId, fileName },
      select: { id: true },
    });
    expect(evidence).not.toBeNull();

    const fileStatus = await page.evaluate(async (url) => {
      const response = await fetch(url);
      return response.status;
    }, `/api/portal/${openToken}/files/${evidence!.id}?inline=true`);
    expect(fileStatus).toBe(200);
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
    await expect(page.getByText("E2E submitted answer").first()).toBeVisible();
  });
});
