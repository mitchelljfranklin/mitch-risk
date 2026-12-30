import { expect, test } from "@playwright/test";

import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import {
  createAssessment,
  getAssessmentByToken,
  saveResponsesForInternalUse,
  sendAssessment,
  submitAssessment,
} from "@/lib/db/assessments";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";

// Self-contained fixture: builds a minimal one-section template, sends an
// assessment for it and returns the portal token plus the vendor id for
// cleanup. Lives per-spec so the shared E2E Assessment journey is untouched.
async function createPortalFixture(
  questions: QuestionInput[],
): Promise<{ token: string; vendorId: string; assessmentId: string }> {
  const name = `E2E Portal ${Date.now()}`;
  const template = await createTemplate({ name, description: "" });
  const section = await addSection(template.id, "General");
  for (const question of questions) {
    await addQuestion(section.id, question);
  }
  await publishTemplate(template.id);

  const vendor = await createVendor({
    name: `${name} Vendor`,
    contactName: "",
    contactEmail: "portal-journey@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const assessment = await createAssessment(vendor.id, {
    title: `${name} Assessment`,
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  const { accessToken } = await sendAssessment(assessment.id);
  return {
    token: accessToken,
    vendorId: vendor.id,
    assessmentId: assessment.id,
  };
}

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

test("portal question controls expose accessible names", async ({ page }) => {
  const fixture = await createPortalFixture([
    buildQuestion({ text: "Do you enforce MFA?", type: "YES_NO" }),
    buildQuestion({
      text: "Describe your access policy",
      type: "FREE_TEXT",
      helpText: "Summarise the controls in place.",
    }),
    buildQuestion({
      text: "Choose a framework",
      type: "COMBOBOX",
      options: ["ISO 27001", "SOC 2"],
    }),
    buildQuestion({ text: "Rate your maturity", type: "RATING" }),
    buildQuestion({ text: "Contact email", type: "EMAIL" }),
    buildQuestion({ text: "Evidence file", type: "FILE_UPLOAD" }),
    buildQuestion({
      text: "Confirm policy published",
      type: "CHECKBOX",
    }),
  ]);

  try {
    await page.goto(`/portal/${fixture.token}`);

    const mfaGroup = page.getByRole("radiogroup", {
      name: "Do you enforce MFA?",
    });
    await expect(mfaGroup).toBeVisible();
    await expect(mfaGroup).toHaveAttribute("aria-required", "true");

    const policy = page.getByRole("textbox", {
      name: "Describe your access policy",
    });
    await expect(policy).toBeVisible();
    await expect(policy).toHaveAttribute("aria-required", "true");
    await expect(policy).toHaveAccessibleDescription(
      "Summarise the controls in place.",
    );

    await expect(
      page.getByRole("combobox", { name: "Choose a framework" }),
    ).toBeVisible();
    await expect(
      page.getByRole("radiogroup", { name: "Rate your maturity" }),
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Contact email" }),
    ).toBeVisible();
    await expect(page.getByLabel("Evidence file")).toBeVisible();
    await expect(
      page.getByRole("checkbox", {
        name: "Confirm policy published I confirm this statement",
      }),
    ).toBeVisible();
  } finally {
    await deleteVendor(fixture.vendorId);
  }
});

test("uploads a multi-megabyte file through the portal", async ({ page }) => {
  const fixture = await createPortalFixture([
    buildQuestion({
      text: "Upload your security policy",
      type: "FILE_UPLOAD",
    }),
  ]);

  try {
    await page.goto(`/portal/${fixture.token}`);
    await page.waitForLoadState("networkidle");
    const contents = Buffer.alloc(12 * 1024 * 1024, 0x20);
    contents.write("%PDF-1.4\n", 0, "utf8");
    await page.locator('input[type="file"]').setInputFiles({
      name: "large-policy.pdf",
      mimeType: "application/pdf",
      buffer: contents,
    });

    await expect(page.getByText("Uploaded: large-policy.pdf")).toBeVisible({
      timeout: 30000,
    });
  } finally {
    await deleteVendor(fixture.vendorId);
  }
});

test("supports multiple evidence files and keeps removal in sync", async ({
  page,
}) => {
  const fixture = await createPortalFixture([
    buildQuestion({
      text: "Upload your security policies",
      type: "FILE_UPLOAD",
    }),
  ]);
  const firstFile = {
    name: "access-policy.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\naccess policy\n"),
  };
  const secondFile = {
    name: "retention-policy.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\nretention policy\n"),
  };

  try {
    await page.goto(`/portal/${fixture.token}`);
    await page.waitForLoadState("networkidle");
    const fileInput = page.locator('input[type="file"]');

    for (const file of [firstFile, secondFile]) {
      await fileInput.setInputFiles(file);
      await expect(page.getByText(`Uploaded: ${file.name}`)).toBeVisible({
        timeout: 15_000,
      });
    }

    const evidenceRows = await prisma.evidence.findMany({
      where: { assessmentId: fixture.assessmentId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, fileName: true, assessmentQuestionId: true },
    });
    expect(evidenceRows.map((row) => row.fileName)).toEqual([
      firstFile.name,
      secondFile.name,
    ]);
    const evidenceQuestionId = evidenceRows[0]!.assessmentQuestionId!;

    const responseAfterUploads = await prisma.response.findUnique({
      where: {
        assessmentQuestionId: evidenceQuestionId,
      },
    });
    expect(responseAfterUploads?.value).toEqual([
      firstFile.name,
      secondFile.name,
    ]);

    const fileStatus = await page.evaluate(async (url) => {
      const response = await fetch(url);
      return response.status;
    }, `/api/portal/${fixture.token}/files/${evidenceRows[0]!.id}?inline=true`);
    expect(fileStatus).toBe(200);

    await page
      .locator("span", { hasText: `Uploaded: ${firstFile.name}` })
      .getByRole("button", { name: "Remove" })
      .click();
    await expect(page.getByText(`Uploaded: ${firstFile.name}`)).toHaveCount(0);
    await expect(page.getByText(`Uploaded: ${secondFile.name}`)).toBeVisible();

    const responseAfterFirstRemoval = await prisma.response.findUnique({
      where: {
        assessmentQuestionId: evidenceQuestionId,
      },
    });
    expect(responseAfterFirstRemoval?.value).toEqual([secondFile.name]);

    await page
      .locator("span", { hasText: `Uploaded: ${secondFile.name}` })
      .getByRole("button", { name: "Remove" })
      .click();
    await expect(page.getByText(`Uploaded: ${secondFile.name}`)).toHaveCount(0);

    const responseAfterFinalRemoval = await prisma.response.findUnique({
      where: {
        assessmentQuestionId: evidenceQuestionId,
      },
    });
    expect(responseAfterFinalRemoval?.value).toBeNull();
  } finally {
    await deleteVendor(fixture.vendorId);
  }
});

test("keeps not-applicable in sync with evidence upload and removal", async ({
  page,
}) => {
  const fixture = await createPortalFixture([
    buildQuestion({
      text: "Upload your security policy",
      type: "FILE_UPLOAD",
    }),
  ]);
  const file = {
    name: "access-policy.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\naccess policy\n"),
  };
  const findResponse = () =>
    prisma.response.findFirst({
      where: { assessmentId: fixture.assessmentId },
    });

  try {
    await page.goto(`/portal/${fixture.token}`);
    await page.waitForLoadState("networkidle");
    const fileInput = page.locator('input[type="file"]');
    const notApplicable = page.getByRole("checkbox", {
      name: "Not applicable",
    });

    await fileInput.setInputFiles(file);
    await expect(page.getByText(`Uploaded: ${file.name}`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(notApplicable).not.toBeChecked();

    await notApplicable.click();
    await expect(notApplicable).toBeChecked();
    await expect
      .poll(async () => (await findResponse())?.isNotApplicable)
      .toBe(true);

    await page
      .locator("span", { hasText: `Uploaded: ${file.name}` })
      .getByRole("button", { name: "Remove" })
      .click();
    await expect(page.getByText(`Uploaded: ${file.name}`)).toHaveCount(0);
    await expect(notApplicable).not.toBeChecked();
    await expect
      .poll(async () => (await findResponse())?.isNotApplicable)
      .toBe(false);

    let releaseUpload: (() => void) | null = null;
    await page.route("**/api/portal/**/evidence", async (route) => {
      if (route.request().method() === "POST") {
        await new Promise<void>((resolve) => {
          releaseUpload = resolve;
        });
      }
      await route.continue();
    });

    await fileInput.setInputFiles({ ...file, name: "second-policy.pdf" });
    await expect.poll(() => releaseUpload !== null).toBe(true);
    await expect(notApplicable).toBeDisabled();
    releaseUpload!();
    await expect(page.getByText("Uploaded: second-policy.pdf")).toBeVisible({
      timeout: 15_000,
    });
    await expect(notApplicable).not.toBeChecked();
  } finally {
    await deleteVendor(fixture.vendorId);
  }
});

test("a failed evidence upload clears the uploading state", async ({
  page,
}) => {
  const fixture = await createPortalFixture([
    buildQuestion({
      text: "Upload your security policy",
      type: "FILE_UPLOAD",
    }),
  ]);

  try {
    await page.goto(`/portal/${fixture.token}`);
    await page.waitForLoadState("networkidle");
    await page.route("**/*", (route) => {
      const request = route.request();
      if (
        request.method() === "POST" &&
        request.url().includes("/api/portal/") &&
        request.url().includes("/evidence")
      ) {
        return route.abort();
      }
      return route.continue();
    });

    const contents = Buffer.from("%PDF-1.4\n");
    await page.locator('input[type="file"]').setInputFiles({
      name: "failed-policy.pdf",
      mimeType: "application/pdf",
      buffer: contents,
    });

    await expect(
      page.getByText("Upload failed. Please try again."),
    ).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Uploading…")).toHaveCount(0);
  } finally {
    await deleteVendor(fixture.vendorId);
  }
});

test("a conditionally-revealed question gates visibility and required validation", async ({
  page,
}) => {
  const gateQuestion = buildQuestion({
    text: "Is all data at rest encrypted?",
    type: "YES_NO",
  });
  const conditionalChild = buildQuestion({
    text: "Describe your encryption tooling",
    type: "FREE_TEXT",
    conditionalLogic: {
      match: "all",
      rules: [
        {
          questionId: "", // patched below to the persisted gate question id
          operator: "equals",
          value: "YES",
        },
      ],
    },
  });

  // The rule must reference the stored question id of the gate question.
  const template = await createTemplate({
    name: `E2E Conditional ${Date.now()}`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  const storedGate = await addQuestion(section.id, gateQuestion);
  conditionalChild.conditionalLogic!.rules[0]!.questionId = storedGate.id;
  await addQuestion(section.id, conditionalChild);
  await publishTemplate(template.id);

  const vendor = await createVendor({
    name: `E2E Conditional ${Date.now()} Vendor`,
    contactName: "",
    contactEmail: "conditional@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const assessment = await createAssessment(vendor.id, {
    title: "E2E Conditional Assessment",
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  const { accessToken } = await sendAssessment(assessment.id);

  try {
    await page.goto(`/portal/${accessToken}`);
    await expect(
      page.getByRole("heading", { name: "E2E Conditional Assessment" }),
    ).toBeVisible();

    // Child is hidden while the gate answer does not satisfy the rule.
    await expect(
      page.getByText("Describe your encryption tooling"),
    ).toHaveCount(0);

    const gateGroup = page.getByRole("radiogroup").first();

    // Satisfy the rule -> child appears.
    await gateGroup.getByLabel("Yes").check();
    await expect(
      page.getByText("Describe your encryption tooling"),
    ).toBeVisible();

    // Fill the conditional answer, then un-satisfy the rule: a hidden
    // required question must never block submission.
    await page.locator("textarea").first().fill("BitLocker across endpoints.");
    await gateGroup.getByLabel("No").check();
    await expect(
      page.getByText("Describe your encryption tooling"),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Submit questionnaire" }).click();
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(
      page.getByText("Your responses have been submitted."),
    ).toBeVisible();
  } finally {
    await deleteVendor(vendor.id);
  }
});

test("vendor replies to a vendor-visible comment while the portal is editable", async ({
  page,
}) => {
  const fixture = await createPortalFixture([
    buildQuestion({ text: "Do you enforce MFA?", type: "YES_NO" }),
  ]);
  try {
    const portal = await getAssessmentByToken(fixture.token);
    if (!portal) throw new Error("portal not found");
    const question = portal.questions[0];
    await prisma.comment.create({
      data: {
        assessmentId: fixture.assessmentId,
        assessmentQuestionId: question.id,
        authorType: "INTERNAL",
        authorName: "Reviewer",
        body: "Please clarify your MFA coverage.",
        visibility: "VENDOR",
      },
    });

    await page.goto(`/portal/${fixture.token}`);
    await expect(
      page.getByText("Please clarify your MFA coverage."),
    ).toBeVisible();
    const commentBox = page.getByRole("textbox", { name: "Add a comment…" });
    await commentBox.fill("MFA is enforced for all staff.");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(commentBox).toHaveValue("", { timeout: 15000 });
    await expect(
      page.locator("p").filter({ hasText: "MFA is enforced for all staff." }),
    ).toBeVisible();
    const vendorComment = await prisma.comment.findFirst({
      where: {
        assessmentId: fixture.assessmentId,
        authorType: "VENDOR",
        body: "MFA is enforced for all staff.",
      },
    });
    expect(vendorComment).not.toBeNull();
  } finally {
    await deleteVendor(fixture.vendorId);
  }
});

test("submitted portal shows formatted answers, comments and evidence without login", async ({
  page,
}) => {
  const fixture = await createPortalFixture([
    buildQuestion({ text: "Do you enforce MFA?", type: "YES_NO" }),
    buildQuestion({
      text: "Which frameworks apply?",
      type: "MULTI_SELECT",
      options: ["Option A", "Option B"],
    }),
  ]);
  let storageKey: string | null = null;
  try {
    const portal = await getAssessmentByToken(fixture.token);
    if (!portal) throw new Error("portal not found");
    const mfaQuestion = portal.questions.find(
      (question) => question.type === "YES_NO",
    );
    const frameworksQuestion = portal.questions.find(
      (question) => question.type === "MULTI_SELECT",
    );
    if (!mfaQuestion || !frameworksQuestion) {
      throw new Error("questions not found");
    }
    await saveResponsesForInternalUse(fixture.token, [
      {
        assessmentQuestionId: mfaQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: frameworksQuestion.id,
        value: ["Option A", "Option B"],
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(fixture.token);

    await prisma.comment.create({
      data: {
        assessmentId: fixture.assessmentId,
        assessmentQuestionId: mfaQuestion.id,
        authorType: "INTERNAL",
        authorName: "Reviewer",
        body: "Clarification note retained.",
        visibility: "VENDOR",
      },
    });

    storageKey = toManagedStorageKey(`e2e/portal-submitted-${Date.now()}.pdf`);
    const evidenceBytes = Buffer.from("%PDF-1.4\n");
    await storage.save(storageKey, evidenceBytes);
    const evidence = await prisma.evidence.create({
      data: {
        assessmentId: fixture.assessmentId,
        assessmentQuestionId: mfaQuestion.id,
        fileName: "policy.pdf",
        storageKey,
        mimeType: "application/pdf",
        sizeBytes: evidenceBytes.length,
      },
      select: { id: true },
    });

    await page.goto(`/portal/${fixture.token}`);
    await expect(
      page.getByText("Your responses have been submitted."),
    ).toBeVisible();
    await expect(page.getByText("Do you enforce MFA?")).toBeVisible();
    await expect(page.getByText("Option A, Option B")).toBeVisible();
    await expect(page.getByText("Clarification note retained.")).toBeVisible();

    const link = page.getByRole("link", { name: "policy.pdf" });
    const href = await link.getAttribute("href");
    expect(href).toBe(
      `/api/portal/${encodeURIComponent(fixture.token)}/files/${evidence.id}?inline=true`,
    );
    if (!href) throw new Error("evidence link missing");
    const fileResponse = await page.request.get(href);
    expect(fileResponse.status()).toBe(200);
    expect(fileResponse.headers()["content-type"]).toContain("application/pdf");
    expect(fileResponse.headers()["cache-control"]).toContain("no-store");

    const invalidTokenResponse = await page.request.get(
      `/api/portal/not-a-real-token/files/${evidence.id}?inline=true`,
    );
    expect(invalidTokenResponse.status()).toBe(404);
  } finally {
    if (storageKey) {
      await storage.delete(storageKey).catch(() => {
        // file already gone
      });
    }
    await deleteVendor(fixture.vendorId);
  }
});

test("autosave persists progress that survives a full reload", async ({
  page,
}) => {
  // Owns a dedicated fixture so the shared E2E Assessment's submit state
  // from the sibling spec cannot bleed into this journey.
  const fixture = await createPortalFixture([
    buildQuestion({ text: "Do you enforce MFA?", type: "YES_NO" }),
    buildQuestion({
      text: "Describe your access policy",
      type: "FREE_TEXT",
    }),
  ]);

  try {
    await page.goto(`/portal/${fixture.token}`);
    await expect(
      page.getByRole("heading", { name: /E2E Portal \d+ Assessment/ }),
    ).toBeVisible();

    const draftAnswer =
      "Role-based access control with quarterly entitlement reviews.";
    await page.locator("textarea").first().fill(draftAnswer);

    // Autosave indicator confirms the server round-trip happened before the
    // reload - exactly the path that used to silently drop progress.
    await expect(page.getByText(/^Saved at |^Last saved at /)).toBeVisible({
      timeout: 15000,
    });

    await page.reload();
    await expect(
      page.getByRole("heading", { name: /E2E Portal \d+ Assessment/ }),
    ).toBeVisible();
    await expect(page.locator("textarea").first()).toHaveValue(draftAnswer);

    await page.getByLabel("Yes").check();
    await page.getByRole("button", { name: "Submit questionnaire" }).click();
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(
      page.getByText("Your responses have been submitted."),
    ).toBeVisible();
  } finally {
    await deleteVendor(fixture.vendorId);
  }
});
