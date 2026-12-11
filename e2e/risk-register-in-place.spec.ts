import { expect, test } from "@playwright/test";

import {
  expectDocumentAlive,
  markDocumentAlive,
  signInAsAdmin,
} from "./helpers";

test("risk register filters and responsibility mode update without a document reload", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/risk-register");
  await markDocumentAlive(page);

  await page
    .getByRole("combobox", { name: "Filter findings by severity" })
    .click();
  await page.getByRole("option", { name: "Critical" }).click();
  await expect(page).toHaveURL(/severity=CRITICAL/);
  await expectDocumentAlive(page);

  await page
    .getByRole("combobox", { name: "Filter by responsibility" })
    .click();
  await page.getByRole("option", { name: "Customer responsibility" }).click();
  await expect(page).toHaveURL(/responsibility=1/);
  await expectDocumentAlive(page);

  await page.getByRole("combobox", { name: "Status" }).click();
  await expect(page.getByRole("option", { name: "Pending" })).toBeVisible();
});
