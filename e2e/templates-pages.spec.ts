import { expect, test } from "@playwright/test";

import {
  addQuestion,
  addSection,
  createTemplate,
  deleteTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { prisma } from "@/lib/prisma";

import { signInAsAdmin, signInAsViewer } from "./helpers";

test("templates list opens the read-only builder and preview", async ({
  page,
}) => {
  const suffix = Date.now();
  let templateId: string | null = null;

  try {
    const template = await createTemplate({
      name: `E2E Published Template ${suffix}`,
      description: "Published template description.",
    });
    templateId = template.id;
    const section = await addSection(template.id, "General");
    await addQuestion(section.id, {
      text: "Do you enforce MFA?",
      helpText: "",
      type: "YES_NO",
      riskWeight: "MEDIUM",
      required: true,
      options: [],
      expectedAnswer: "YES",
      conditionalLogic: { match: "all", rules: [] },
      controlIds: [],
    });
    await publishTemplate(template.id);

    await signInAsAdmin(page);
    await page.goto("/templates");

    await expect(
      page.getByRole("heading", { level: 1, name: "Templates" }),
    ).toBeVisible();
    const cardLink = page.locator(`a[href="/templates/${template.id}"]`);
    await expect(cardLink).toBeVisible();
    await expect(
      cardLink.getByText("Published template description."),
    ).toBeVisible();
    await cardLink.click();
    await page.waitForURL(`**/templates/${template.id}`);

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      template.name,
    );
    await expect(
      page.getByText("Published template description.", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "This version is published and read-only. Create a new version to make changes.",
      ),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /General/ })).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "General" }),
    ).toBeVisible();
    await expect(page.getByText("Do you enforce MFA?")).toBeVisible();
    await expect(page.getByRole("link", { name: "Add question" })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("button", { name: "Delete section" }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Template actions" }).click();
    await page.getByRole("menuitem", { name: "Preview" }).click();
    await page.waitForURL(`**/templates/${template.id}/preview`);

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      template.name,
    );
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await expect(page.getByText(/Read-only preview/)).toBeVisible();
    await expect(page.getByText("Do you enforce MFA?")).toBeVisible();
  } finally {
    if (templateId) await deleteTemplate(templateId);
  }
});

test("draft template builder exposes aligned section and question actions", async ({
  page,
}) => {
  const suffix = Date.now();
  let templateId: string | null = null;

  try {
    const template = await createTemplate({
      name: `E2E Draft Template ${suffix}`,
      description: "Draft template description.",
    });
    templateId = template.id;
    const section = await addSection(template.id, "General");
    const question = await addQuestion(section.id, {
      text: "Describe your access policy",
      helpText: "",
      type: "FREE_TEXT",
      riskWeight: "MEDIUM",
      required: true,
      options: [],
      expectedAnswer: "",
      conditionalLogic: { match: "all", rules: [] },
      controlIds: [],
    });

    await signInAsAdmin(page);
    await page.goto(`/templates/${template.id}`);

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      template.name,
    );
    await expect(
      page.getByText("Draft template description.", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("This version is published and read-only."),
    ).toHaveCount(0);
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
      template.name,
    );
    await expect(page.getByLabel("Description", { exact: true })).toHaveValue(
      "Draft template description.",
    );
    await expect(
      page.getByRole("button", { name: "Save details" }),
    ).toBeVisible();
    await expect(page.getByLabel("Rename")).toHaveValue("General");
    await expect(
      page.getByRole("button", { name: "Move section up" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Move section down" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Delete section" }),
    ).toBeVisible();
    await expect(page.getByText("Describe your access policy")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Edit", exact: true }),
    ).toBeVisible();
    await expect(
      page
        .locator('form[id^="delete-question-"]')
        .getByRole("button", { name: "Delete", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Add question" }),
    ).toBeVisible();
    await expect(page.getByLabel("Section title")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add section" }),
    ).toBeVisible();

    await page.getByLabel("Rename").fill("Access Control");
    await page.getByRole("button", { name: "Rename" }).click();
    await expect
      .poll(async () => {
        const updated = await prisma.section.findUnique({
          where: { id: section.id },
          select: { title: true },
        });
        return updated?.title;
      })
      .toBe("Access Control");

    const updatedName = `E2E Draft Template Updated ${suffix}`;
    await page.getByLabel("Name", { exact: true }).fill(updatedName);
    await page.getByRole("button", { name: "Save details" }).click();
    await expect
      .poll(async () => {
        const updated = await prisma.template.findUnique({
          where: { id: template.id },
          select: { name: true },
        });
        return updated?.name;
      })
      .toBe(updatedName);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      updatedName,
    );
    await expect(page.getByLabel("Rename")).toHaveValue("Access Control");

    await page.getByRole("link", { name: "Edit", exact: true }).click();
    await page.waitForURL(/\/questions\/.+\/edit$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Edit question" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Question details" }),
    ).toBeVisible();
    await page.goto(`/templates/${template.id}`);

    await page.getByRole("link", { name: "Add question" }).click();
    await page.waitForURL(/\/questions\/new$/);
    await expect(
      page.getByRole("heading", { level: 2, name: "Question details" }),
    ).toBeVisible();
    await page.goto(`/templates/${template.id}`);

    await page
      .locator('form[id^="delete-question-"]')
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    const questionDialog = page.getByRole("alertdialog");
    await expect(questionDialog).toBeVisible();
    await questionDialog
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(questionDialog).toBeHidden();
    await expect
      .poll(async () => prisma.question.count({ where: { id: question.id } }))
      .toBe(0);
    await expect(page.getByText("Describe your access policy")).toHaveCount(0);

    await page.getByLabel("Section title").fill("New Section");
    await page.getByRole("button", { name: "Add section" }).click();
    await expect
      .poll(async () =>
        prisma.section.count({ where: { templateId: template.id } }),
      )
      .toBe(2);
    await expect(page.getByLabel("Rename", { exact: true }).nth(1)).toHaveValue(
      "New Section",
    );

    await page.getByRole("button", { name: "Delete section" }).last().click();
    const sectionDialog = page.getByRole("alertdialog");
    await expect(sectionDialog).toBeVisible();
    await sectionDialog
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(sectionDialog).toBeHidden();
    await expect
      .poll(async () =>
        prisma.section.count({ where: { templateId: template.id } }),
      )
      .toBe(1);
    await expect(page.getByLabel("Rename", { exact: true })).toHaveCount(1);
    await expect(page.getByLabel("Rename", { exact: true })).toHaveValue(
      "Access Control",
    );
  } finally {
    if (templateId) await deleteTemplate(templateId);
  }
});

test("a viewer sees a read-only draft template builder", async ({ page }) => {
  const suffix = Date.now();
  let templateId: string | null = null;

  try {
    const template = await createTemplate({
      name: `E2E Draft Template Viewer ${suffix}`,
      description: "Viewer draft template.",
    });
    templateId = template.id;
    const section = await addSection(template.id, "General");
    await addQuestion(section.id, {
      text: "Describe your access policy",
      helpText: "",
      type: "FREE_TEXT",
      riskWeight: "MEDIUM",
      required: true,
      options: [],
      expectedAnswer: "",
      conditionalLogic: { match: "all", rules: [] },
      controlIds: [],
    });

    await signInAsViewer(page);
    await page.goto(`/templates/${template.id}`);

    await expect(
      page.getByText(
        "This draft is read-only because your role does not include permission to edit templates.",
      ),
    ).toBeVisible();
    await expect(page.getByLabel("Name", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Rename" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Delete section" }),
    ).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Add question" })).toHaveCount(
      0,
    );
    await expect(page.getByRole("button", { name: "Add section" })).toHaveCount(
      0,
    );
  } finally {
    if (templateId) await deleteTemplate(templateId);
  }
});

test("a viewer sees read-only copy on a published template without create actions", async ({
  page,
}) => {
  const suffix = Date.now();
  let templateId: string | null = null;

  try {
    const template = await createTemplate({
      name: `E2E Published Template Viewer ${suffix}`,
      description: "Viewer published template.",
    });
    templateId = template.id;
    const section = await addSection(template.id, "General");
    await addQuestion(section.id, {
      text: "Do you enforce MFA?",
      helpText: "",
      type: "YES_NO",
      riskWeight: "MEDIUM",
      required: true,
      options: [],
      expectedAnswer: "YES",
      conditionalLogic: { match: "all", rules: [] },
      controlIds: [],
    });
    await publishTemplate(template.id);

    await signInAsViewer(page);
    await page.goto(`/templates/${template.id}`);

    await expect(
      page.getByText("This version is read-only.", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Create new version" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  } finally {
    if (templateId) await deleteTemplate(templateId);
  }
});

test("selected controls hidden by the filter still persist on save", async ({
  page,
}) => {
  const suffix = Date.now();
  let templateId: string | null = null;

  try {
    const controls = await prisma.control.findMany({
      take: 10,
      select: { id: true, code: true, title: true },
    });
    const firstControl = controls[0];
    const secondControl = controls.find(
      (control) => control.code !== firstControl?.code,
    );
    if (!firstControl || !secondControl) {
      throw new Error("E2E controls missing");
    }

    const template = await createTemplate({
      name: `E2E Control Filter Template ${suffix}`,
      description: "",
    });
    templateId = template.id;
    const section = await addSection(template.id, "General");

    await signInAsAdmin(page);
    await page.goto(
      `/templates/${template.id}/sections/${section.id}/questions/new`,
    );

    await page.getByLabel("Question text").fill("Filtered control persistence");
    const firstCheckbox = page.locator(`[id$="-control-${firstControl.id}"]`);
    const secondCheckbox = page.locator(`[id$="-control-${secondControl.id}"]`);
    await firstCheckbox.click();
    await secondCheckbox.click();
    await expect(firstCheckbox).toHaveAttribute("aria-checked", "true");
    await expect(secondCheckbox).toHaveAttribute("aria-checked", "true");

    await page
      .getByRole("textbox", { name: /Filter controls/ })
      .fill(firstControl.code);
    await expect(secondCheckbox).toHaveCount(0);

    await page.getByRole("button", { name: "Save question" }).click();
    await page.waitForURL(`**/templates/${template.id}`);

    const savedQuestion = await prisma.question.findFirstOrThrow({
      where: {
        sectionId: section.id,
        text: "Filtered control persistence",
      },
      include: { controls: true },
    });
    const savedControlIds = savedQuestion.controls
      .map((link) => link.controlId)
      .sort();
    expect(savedControlIds).toEqual([firstControl.id, secondControl.id].sort());
  } finally {
    if (templateId) await deleteTemplate(templateId);
  }
});
