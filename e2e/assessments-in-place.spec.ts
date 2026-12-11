import { expect, test } from "@playwright/test";

import {
  expectDocumentAlive,
  markDocumentAlive,
  signInAsAdmin,
} from "./helpers";

test("assessment list filters, sorting and scope update without a document reload", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/assessments");
  await markDocumentAlive(page);

  await page.getByRole("button", { name: "Due", exact: true }).click();
  await expect(page).toHaveURL(/sort=due/);
  await expectDocumentAlive(page);
  await expect(
    page.getByRole("combobox", { name: "Sort assessments" }),
  ).toContainText(/due/i);

  await page.getByLabel("Search").fill("no-such-assessment");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/query=no-such-assessment/);
  await expectDocumentAlive(page);
  await expect(
    page.getByText("No assessments match the selected filters."),
  ).toBeVisible();

  await page
    .getByRole("group", { name: "Filter assessments by scope" })
    .getByRole("button", { name: "Mine" })
    .click();
  await expect(page).toHaveURL(/scope=mine/);
  await expectDocumentAlive(page);
});
