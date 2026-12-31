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
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";
import { E2E_ADMIN_EMAIL } from "./global-setup";
import { signInAsAdmin, waitForAppHydrated } from "./helpers";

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

test("assessment detail is a lifecycle workspace with in-place review tools", async ({
  page,
}) => {
  const timestamp = Date.now();
  const template = await createTemplate({
    name: `E2E Assessment Workspace ${timestamp}`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  const requiredQuestion = `Do you enforce MFA ${timestamp}?`;
  const optionalQuestion = `Describe your access policy ${timestamp}`;
  await addQuestion(
    section.id,
    buildQuestion({
      text: requiredQuestion,
      type: "YES_NO",
      expectedAnswer: "YES",
    }),
  );
  await addQuestion(
    section.id,
    buildQuestion({
      text: optionalQuestion,
      type: "FREE_TEXT",
      required: false,
    }),
  );
  await publishTemplate(template.id);

  const vendor = await createVendor({
    name: `E2E Assessment Workspace Vendor ${timestamp}`,
    contactName: "",
    contactEmail: "assessment-workspace@example.test",
    tier: "HIGH",
    website: "",
    notes: "",
  });

  let evidenceStorageKey: string | null = null;

  try {
    const assessment = await createAssessment(vendor.id, {
      title: `E2E Assessment Workspace Assessment ${timestamp}`,
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);
    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");
    const required = portal.questions.find(
      (question) => question.text === requiredQuestion,
    );
    if (!required) throw new Error("required question not found");
    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: required.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);

    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { email: E2E_ADMIN_EMAIL },
      select: { id: true },
    });
    const requiredResponse = await prisma.response.findUniqueOrThrow({
      where: { assessmentQuestionId: required.id },
      select: { id: true },
    });
    await prisma.answerReview.create({
      data: {
        responseId: requiredResponse.id,
        reviewerId: adminUser.id,
        decision: "APPROVED",
        note: "MFA enforcement verified.",
      },
    });

    const storageKey = toManagedStorageKey(
      `e2e/assessment-workspace-${timestamp}.pdf`,
    );
    evidenceStorageKey = storageKey;
    const evidenceBytes = Buffer.from("%PDF-1.4\n");
    await storage.save(storageKey, evidenceBytes);
    const evidence = await prisma.evidence.create({
      data: {
        assessmentId: assessment.id,
        assessmentQuestionId: required.id,
        fileName: "policy.pdf",
        storageKey,
        mimeType: "application/pdf",
        sizeBytes: evidenceBytes.length,
      },
      select: { id: true },
    });

    const vendorFile = await page.request.get(
      `/api/portal/${encodeURIComponent(token)}/files/${evidence.id}?inline=true`,
    );
    expect(vendorFile.status()).toBe(200);
    expect(vendorFile.headers()["content-type"]).toContain("application/pdf");

    await signInAsAdmin(page);
    await page.goto(`/assessments/${assessment.id}`);

    await expect(
      page.getByRole("list", { name: "Assessment lifecycle" }),
    ).toBeVisible();
    await expect(page.getByText("Due date", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Submitted", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText("Review progress")).toBeVisible();

    const rail = page.locator("#main-content aside");
    await expect(rail).toBeVisible();
    await expect(rail).toHaveCSS("position", "sticky");
    await expect
      .poll(() => rail.evaluate((element) => getComputedStyle(element).top))
      .not.toBe("auto");

    const requiredCard = page
      .locator("article")
      .filter({ hasText: requiredQuestion });
    await expect(requiredCard).toContainText("Expected YES");
    await expect(requiredCard).toContainText("Medium weight");
    await expect(requiredCard).toContainText("Section score 100%");
    await expect(
      requiredCard.getByText("Approved", { exact: true }),
    ).toBeVisible();
    await expect(requiredCard.getByText(/Reviewed by E2E Admin/)).toBeVisible();
    await requiredCard.getByRole("button", { name: "Expand" }).click();
    await expect(
      requiredCard.getByRole("combobox", { name: "Review decision" }),
    ).toBeVisible();
    await expect(requiredCard.getByLabel("Answer")).toHaveValue("YES");
    await expect(requiredCard.getByLabel("Note for the vendor")).toHaveValue(
      "MFA enforcement verified.",
    );
    const decisionForm = requiredCard.locator(
      'form:has(select[name="decision"])',
    );
    await expect(
      decisionForm.getByText("Internal", { exact: true }),
    ).toBeVisible();
    await expect(
      decisionForm.getByRole("button", { name: "Save decision" }),
    ).toBeVisible();
    await decisionForm.getByRole("combobox").click();
    await page
      .getByRole("listbox")
      .getByRole("option", { name: "Request clarification" })
      .click();
    await expect(
      decisionForm.getByText("Visible to vendor", { exact: true }),
    ).toBeVisible();
    await expect(
      requiredCard.getByText("Unsaved changes", { exact: true }),
    ).toBeVisible();
    const discardDialog = page.getByRole("alertdialog");
    const filters = page.getByRole("group", { name: "Review filters" });
    const searchInput = page.getByRole("textbox", { name: "Search responses" });

    await filters.getByRole("button", { name: "Unanswered (1)" }).click();
    await expect(discardDialog).toBeVisible();
    await discardDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(discardDialog).toBeHidden();
    await expect(requiredCard).toBeVisible();
    await expect(
      decisionForm.getByRole("combobox", { name: "Review decision" }),
    ).toContainText("Request clarification");

    await searchInput.fill("no matching dirty question");
    await expect(discardDialog).toBeVisible();
    await discardDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(discardDialog).toBeHidden();
    await expect(searchInput).toHaveValue("");
    await expect(requiredCard).toBeVisible();

    await page.getByRole("button", { name: "Collapse section" }).click();
    await expect(discardDialog).toBeVisible();
    await discardDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(discardDialog).toBeHidden();
    await expect(requiredCard).toBeVisible();

    await requiredCard.getByRole("button", { name: "Collapse" }).click();
    await expect(discardDialog).toBeVisible();
    await expect(
      discardDialog.getByText("Discard unsaved changes?"),
    ).toBeVisible();
    await discardDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(discardDialog).toBeHidden();
    await requiredCard.getByRole("button", { name: "Collapse" }).click();
    await discardDialog
      .getByRole("button", { name: "Discard changes" })
      .click();
    await requiredCard.getByRole("button", { name: "Expand" }).click();
    await expect(
      decisionForm.getByRole("combobox", { name: "Review decision" }),
    ).toContainText("Approve");
    await expect(
      decisionForm.getByText("Internal", { exact: true }),
    ).toBeVisible();
    await decisionForm.getByRole("combobox").click();
    await page
      .getByRole("listbox")
      .getByRole("option", { name: "Request clarification" })
      .click();
    await expect(
      decisionForm.getByText("Visible to vendor", { exact: true }),
    ).toBeVisible();
    await decisionForm.getByRole("button", { name: "Cancel" }).click();
    await expect(discardDialog).toBeVisible();
    await discardDialog
      .getByRole("button", { name: "Discard changes" })
      .click();
    const expandButton = requiredCard.getByRole("button", {
      name: "Expand",
    });
    await expect(expandButton).toBeVisible();
    await expect(expandButton).toBeFocused();

    await expect(
      filters.getByRole("button", { name: "All (2)" }),
    ).toHaveAttribute("aria-pressed", "true");
    await filters.getByRole("button", { name: "Unanswered (1)" }).click();
    await expect(page.getByText(optionalQuestion)).toBeVisible();
    await expect(page.getByText(requiredQuestion)).toHaveCount(0);

    await page.getByRole("textbox", { name: "Search responses" }).fill("MFA");
    await filters.getByRole("button", { name: "All (2)" }).click();
    await expect(page.getByText(requiredQuestion)).toBeVisible();
    await expect(page.getByText(optionalQuestion)).toHaveCount(0);
    await page
      .getByRole("textbox", { name: "Search responses" })
      .fill("no such response");
    await expect(page.getByText("No matching responses")).toBeVisible();
    await expect(
      page.getByText("No responses match this filter."),
    ).toBeVisible();
    await page.getByRole("textbox", { name: "Search responses" }).fill("");

    await page.getByRole("button", { name: "Collapse section" }).click();
    await expect(page.getByText(requiredQuestion)).toHaveCount(0);
    await page.getByRole("button", { name: "Expand section" }).click();
    await expect(page.getByText(requiredQuestion)).toBeVisible();

    await requiredCard.getByRole("button", { name: "Expand" }).click();
    await decisionForm.getByRole("combobox").click();
    await page
      .getByRole("listbox")
      .getByRole("option", { name: "Request clarification" })
      .click();
    await decisionForm
      .getByLabel("Note for the vendor")
      .fill("Please confirm MFA coverage.");
    await requiredCard
      .getByRole("textbox", { name: "Add a comment" })
      .fill("Draft comment survives save.");
    const reviewResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().includes("/assessments/"),
      { timeout: 60_000 },
    );
    await decisionForm.getByRole("button", { name: "Save decision" }).click();
    await reviewResponse;
    await expect(
      requiredCard.getByText("Clarification requested", { exact: true }),
    ).toBeVisible();
    await expect(
      decisionForm.getByRole("combobox", { name: "Review decision" }),
    ).toContainText("Request clarification");
    await expect(
      decisionForm.getByText("Visible to vendor", { exact: true }),
    ).toBeVisible();
    await expect(decisionForm.getByLabel("Note for the vendor")).toHaveValue(
      "Please confirm MFA coverage.",
    );
    await expect(
      requiredCard.getByRole("textbox", { name: "Add a comment" }),
    ).toHaveValue("Draft comment survives save.");
    await expect(
      requiredCard.getByRole("button", { name: "Collapse" }),
    ).toBeFocused();
    await expect(
      requiredCard.getByText("Unsaved changes", { exact: true }),
    ).toBeVisible();
    await requiredCard.getByRole("button", { name: "Collapse" }).click();
    const commentDialog = page.getByRole("alertdialog");
    await expect(commentDialog).toBeVisible();
    await commentDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(commentDialog).toBeHidden();
    await expect(
      requiredCard.getByRole("textbox", { name: "Add a comment" }),
    ).toHaveValue("Draft comment survives save.");

    await filters.getByRole("button", { name: "Unanswered (1)" }).click();
    await expect(commentDialog).toBeVisible();
    await commentDialog
      .getByRole("button", { name: "Discard changes" })
      .click();
    await expect(page.getByText(requiredQuestion)).toHaveCount(0);
    await expect(page.getByText(optionalQuestion)).toBeVisible();
    await filters.getByRole("button", { name: "All (2)" }).click();
    await expect(requiredCard).toBeVisible();
    await expect(
      requiredCard.getByRole("textbox", { name: "Add a comment" }),
    ).toHaveValue("");

    await expect(
      page.getByText("Vendor access", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Active link", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open portal" })).toBeVisible();
  } finally {
    if (evidenceStorageKey) {
      await storage.delete(evidenceStorageKey).catch(() => {
        // file already gone
      });
    }
    await deleteVendor(vendor.id);
    await prisma.template.deleteMany({ where: { id: template.id } });
  }
});

test("review save clears unsaved state before the route refresh finishes", async ({
  page,
}) => {
  const timestamp = Date.now();
  const template = await createTemplate({
    name: `E2E Review Save ${timestamp}`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  const questionText = `Do you review access ${timestamp}?`;
  await addQuestion(
    section.id,
    buildQuestion({ text: questionText, type: "YES_NO" }),
  );
  await publishTemplate(template.id);

  const vendor = await createVendor({
    name: `E2E Review Save Vendor ${timestamp}`,
    contactName: "",
    contactEmail: "review-save@example.test",
    tier: "",
    website: "",
    notes: "",
  });

  const refreshGate: { release: (() => void) | null } = { release: null };
  const refreshContinued: { resolve: (() => void) | null } = { resolve: null };
  const refreshContinuedPromise = new Promise<void>((resolve) => {
    refreshContinued.resolve = resolve;
  });
  try {
    const assessment = await createAssessment(vendor.id, {
      title: `E2E Review Save Assessment ${timestamp}`,
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);
    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");
    const question = portal.questions.find(
      (candidate) => candidate.text === questionText,
    );
    if (!question) throw new Error("question not found");
    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);

    await signInAsAdmin(page);
    await page.goto(`/assessments/${assessment.id}`);
    await waitForAppHydrated(page);
    const card = page.locator("article").filter({ hasText: questionText });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Expand" }).click();
    const decisionForm = card.locator('form:has(select[name="decision"])');
    await decisionForm.getByRole("combobox").click();
    await page
      .getByRole("listbox")
      .getByRole("option", { name: "Request clarification" })
      .click();
    await decisionForm
      .getByLabel("Note for the vendor")
      .fill("Check access reviews.");
    await expect(
      card.getByText("Unsaved changes", { exact: true }),
    ).toBeVisible();

    const refreshPattern = `**/assessments/${assessment.id}*`;
    const refreshInterception = { resolve: () => {} };
    const refreshIntercepted = new Promise<void>((resolve) => {
      refreshInterception.resolve = resolve;
    });
    await page.route(refreshPattern, async (route) => {
      const request = route.request();
      const holdsRefresh =
        request.method() === "GET" && Boolean(request.headers()["rsc"]);
      if (holdsRefresh) {
        const gate = new Promise<void>((release) => {
          refreshGate.release = release;
        });
        refreshInterception.resolve();
        await gate;
      }
      await route.continue();
      if (holdsRefresh) {
        refreshContinued.resolve?.();
      }
    });

    const reviewResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().includes(`/assessments/${assessment.id}`),
      { timeout: 60_000 },
    );
    await decisionForm.getByRole("button", { name: "Save decision" }).click();
    await reviewResponse;
    await refreshIntercepted;

    await expect(
      card.getByText("Unsaved changes", { exact: true }),
    ).toHaveCount(0);
    await card.getByRole("button", { name: "Collapse" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Expand" })).toBeVisible();

    refreshGate.release?.();
    refreshGate.release = null;
    await refreshContinuedPromise;
    await page.unroute(refreshPattern);
    await page.waitForLoadState("networkidle");
  } finally {
    refreshGate.release?.();
    await deleteVendor(vendor.id);
    await prisma.template.deleteMany({ where: { id: template.id } });
  }
});

test("assessment detail shows an empty state when no questions remain", async ({
  page,
}) => {
  const timestamp = Date.now();
  const template = await createTemplate({
    name: `E2E Empty Assessment ${timestamp}`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  await addQuestion(
    section.id,
    buildQuestion({
      text: `Optional question ${timestamp}`,
      type: "FREE_TEXT",
      required: false,
    }),
  );
  await publishTemplate(template.id);

  const vendor = await createVendor({
    name: `E2E Empty Assessment Vendor ${timestamp}`,
    contactName: "",
    contactEmail: "assessment-empty@example.test",
    tier: "",
    website: "",
    notes: "",
  });

  try {
    const assessment = await createAssessment(vendor.id, {
      title: `E2E Empty Assessment ${timestamp}`,
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);
    await submitAssessment(token);
    await prisma.assessmentQuestion.deleteMany({
      where: { assessmentId: assessment.id },
    });

    await signInAsAdmin(page);
    await page.goto(`/assessments/${assessment.id}`);

    await expect(
      page.getByText("No questions in this assessment"),
    ).toBeVisible();
    await expect(
      page.getByText("This assessment has no questions to review."),
    ).toBeVisible();
  } finally {
    await deleteVendor(vendor.id);
    await prisma.template.deleteMany({ where: { id: template.id } });
  }
});
