import { expect, test } from "@playwright/test";

import {
  addQuestion,
  addSection,
  createTemplate,
  deleteTemplate,
  publishTemplate,
} from "@/lib/db/templates";

import { signInAsAdmin } from "./helpers";

test("templates list opens the read-only builder and preview", async ({
  page,
}) => {
  const suffix = Date.now();
  const template = await createTemplate({
    name: `E2E Published Template ${suffix}`,
    description: "Published template description.",
  });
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

  try {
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
    await deleteTemplate(template.id);
  }
});

test("draft template builder exposes aligned section and question actions", async ({
  page,
}) => {
  const suffix = Date.now();
  const template = await createTemplate({
    name: `E2E Draft Template ${suffix}`,
    description: "Draft template description.",
  });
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

  try {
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
  } finally {
    await deleteTemplate(template.id);
  }
});
