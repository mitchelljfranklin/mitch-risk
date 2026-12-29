import { expect, test } from "@playwright/test";

import { defaultDueDateInput } from "@/lib/calendar-dates";
import { getAssessmentSettings } from "@/lib/settings";

import { signInAsAdmin } from "./helpers";

test("new assessment forms prefill the configured default due date", async ({
  page,
}) => {
  const settings = await getAssessmentSettings();
  const expectedDueDate = defaultDueDateInput(
    new Date(),
    settings.defaultDueInDays,
  );

  await signInAsAdmin(page);

  await page.goto("/assessments/new");
  await expect(page.locator("#dueDate")).toHaveValue(expectedDueDate);

  await page.goto("/self-assessment/new");
  await expect(page.locator("#dueDate")).toHaveValue(expectedDueDate);

  await page.goto("/vendors/bulk-send");
  await expect(page.locator("#dueDate")).toHaveValue(expectedDueDate);
});
