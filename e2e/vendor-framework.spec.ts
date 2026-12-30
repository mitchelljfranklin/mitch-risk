import { expect, test } from "@playwright/test";

import {
  createAssessment,
  getAssessmentByToken,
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
import { createUser } from "@/lib/db/users";
import { PERMISSIONS } from "@/lib/permissions";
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

test("vendor compliance tab and framework results use comparison-first views", async ({
  page,
  browser,
}) => {
  const timestamp = Date.now();
  const framework = await prisma.framework.findFirstOrThrow({
    where: { name: "ISO 27001" },
    select: { id: true, name: true, version: true },
  });
  const controls = await prisma.control.findMany({
    where: { frameworkId: framework.id },
    orderBy: [{ order: "asc" }, { code: "asc" }],
    take: 2,
    select: { id: true, domain: true },
  });
  if (controls.length < 2) {
    throw new Error("ISO 27001 needs at least two controls for this test");
  }
  const frameworkControlCount = await prisma.control.count({
    where: { frameworkId: framework.id },
  });
  const domainControlCount = await prisma.control.count({
    where: { frameworkId: framework.id, domain: controls[0].domain },
  });

  const template = await createTemplate({
    name: `E2E Vendor Framework ${timestamp}`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  await addQuestion(
    section.id,
    buildQuestion({
      text: "Control one compliant?",
      type: "YES_NO",
      expectedAnswer: "YES",
      controlIds: [controls[0].id],
    }),
  );
  await addQuestion(
    section.id,
    buildQuestion({
      text: "Control two compliant?",
      type: "YES_NO",
      expectedAnswer: "YES",
      controlIds: [controls[1].id],
    }),
  );
  await publishTemplate(template.id);

  const vendor = await createVendor({
    name: `E2E Vendor Framework Vendor ${timestamp}`,
    contactName: "",
    contactEmail: "vendor-framework@example.test",
    tier: "HIGH",
    website: "",
    notes: "",
  });
  const role = await prisma.role.create({
    data: {
      name: `E2E Vendor Framework Role ${timestamp}`,
      description: "vendor-only viewer",
      permissions: [PERMISSIONS.VENDORS_VIEW],
    },
  });
  const actorEmail = `e2e-vendor-framework-${timestamp}@example.test`;
  await createUser({
    name: "E2E Vendor Framework Viewer",
    email: actorEmail,
    password: "vendor-framework-password-12345",
    roleId: role.id,
  });

  try {
    const assessment = await createAssessment(vendor.id, {
      title: "E2E Vendor Framework Assessment",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);
    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");
    const firstQuestion = portal.questions.find(
      (question) => question.text === "Control one compliant?",
    );
    const secondQuestion = portal.questions.find(
      (question) => question.text === "Control two compliant?",
    );
    if (!firstQuestion || !secondQuestion) {
      throw new Error("questions not found");
    }
    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: firstQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: secondQuestion.id,
        value: "NO",
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);

    await signInAsAdmin(page);
    await page.goto(`/vendors/${vendor.id}?tab=compliance`);
    await expect(page.getByText("Vendor compliance").first()).toBeVisible();
    await expect(page.getByText("Your compliance").first()).toBeVisible();
    await expect(page.getByText("How these numbers differ")).toBeVisible();
    await expect(
      page.getByText("Domain compliance", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText(`${frameworkControlCount} controls`, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(`50% · ${domainControlCount} controls`, { exact: true }),
    ).toBeVisible();
    const frameworkLink = page.locator(
      `a[href^="/vendors/${vendor.id}/frameworks/${framework.id}"]`,
    );
    await expect(frameworkLink).toBeVisible();
    await expect(frameworkLink).toContainText("controls assessed");
    await frameworkLink.click();

    await expect(
      page.getByRole("heading", {
        name: `${framework.name} ${framework.version}`,
      }),
    ).toBeVisible();
    await expect(page.getByText("Framework compliance").first()).toBeVisible();
    await expect(page.getByText("How to read these results")).toBeVisible();
    const viewGroup = page.getByRole("group", { name: "Framework view" });
    const comparisonButton = viewGroup.getByRole("button", {
      name: "Domain comparison",
    });
    const radarButton = viewGroup.getByRole("button", { name: "Radar" });
    await expect(comparisonButton).toHaveAttribute("aria-pressed", "true");
    await expect(radarButton).toHaveAttribute("aria-pressed", "false");
    await expect(
      page.getByRole("heading", { name: "Domain comparison" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Status at a glance" }),
    ).toBeVisible();
    const sharedControlCount = await prisma.control.count({
      where: { frameworkId: framework.id, isSharedResponsibility: true },
    });
    const sharedResponsibilityRow = page
      .getByText("Shared-responsibility controls", { exact: true })
      .locator("..")
      .locator("..");
    await expect(sharedResponsibilityRow).toContainText(
      String(sharedControlCount),
    );
    await expect(
      page.getByText("Largest gap domain", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("A.5 Organizational · 50%")).toBeVisible();
    await expect(
      page.getByText(
        "Controls not mapped to any question are flagged in Frameworks → Gaps.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Control results" }),
    ).toBeVisible();
    const controlLinks = page.locator(
      `a[href^="/frameworks/${framework.id}/controls/"]`,
    );
    await expect(controlLinks).toHaveCount(frameworkControlCount);
    await expect(
      controlLinks.nth(0).getByText("Compliant", { exact: true }),
    ).toBeVisible();
    await expect(
      controlLinks.nth(0).getByText("100%", { exact: true }),
    ).toBeVisible();
    await expect(
      controlLinks.nth(1).getByText("Gap", { exact: true }),
    ).toBeVisible();
    await expect(
      controlLinks.nth(1).getByText("0%", { exact: true }),
    ).toBeVisible();

    await radarButton.click();
    await expect(radarButton).toHaveAttribute("aria-pressed", "true");
    await expect(comparisonButton).toHaveAttribute("aria-pressed", "false");
    await expect(
      page.getByRole("heading", { name: "Domain compliance radar" }),
    ).toBeVisible();
    await comparisonButton.click();
    await expect(comparisonButton).toHaveAttribute("aria-pressed", "true");

    const controlLink = controlLinks.first();
    await expect(controlLink).toBeVisible();
    await controlLink.click();
    await expect(page.getByText("Guidance", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Shared-responsibility controls", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to framework results" }),
    ).toBeVisible();

    await page.goto(`/vendors/${vendor.id}/compare`);
    await expect(
      page.getByText("Not enough assessments").first(),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to vendor" }),
    ).toHaveAttribute("href", `/vendors/${vendor.id}`);

    const actorContext = await browser.newContext();
    const actorPage = await actorContext.newPage();
    try {
      await actorPage.goto("/login");
      await actorPage.getByLabel("Email").fill(actorEmail);
      await actorPage
        .getByLabel("Password")
        .fill("vendor-framework-password-12345");
      await actorPage.getByRole("button", { name: "Sign in" }).click();
      await actorPage.waitForURL("**/dashboard");
      await actorPage.goto(`/vendors/${vendor.id}?tab=compliance`);
      await expect(
        actorPage.getByText("Your compliance").first(),
      ).toBeVisible();
      await expect(
        actorPage.getByText("Vendor compliance", { exact: true }),
      ).toHaveCount(0);
      await expect(
        actorPage.getByText("Domain compliance", { exact: true }),
      ).toHaveCount(0);
      await expect(
        actorPage.getByText("Framework compliance", { exact: true }),
      ).toHaveCount(0);
      await actorPage.goto(
        `/vendors/${vendor.id}/frameworks/${framework.id}?tab=compliance`,
      );
      await expect(actorPage).toHaveURL(/\/dashboard$/);
      await expect(
        actorPage.getByRole("heading", { name: "Control results" }),
      ).toHaveCount(0);
    } finally {
      await actorContext.close();
    }
  } finally {
    await prisma.user.deleteMany({ where: { email: actorEmail } });
    await prisma.role.deleteMany({ where: { id: role.id } });
    await deleteVendor(vendor.id);
    await prisma.template.deleteMany({ where: { id: template.id } });
  }
});

test("framework controls expose an accessible shared-responsibility toggle", async ({
  page,
}) => {
  const framework = await prisma.framework.findFirstOrThrow({
    where: { name: "ISO 27001" },
    select: { id: true },
  });
  await signInAsAdmin(page);
  await page.goto(`/frameworks/${framework.id}`);
  await expect(
    page.getByText("Shared-responsibility controls", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: /^Shared: .+/ }).first(),
  ).toBeVisible();
});
