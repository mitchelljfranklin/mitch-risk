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
  await page.getByRole("option", { name: "Pending" }).click();
  await expect(page).toHaveURL(/responsibilityStatus=PENDING/);
  await expectDocumentAlive(page);

  await page
    .getByRole("combobox", { name: "Filter by responsibility" })
    .click();
  await page.getByRole("option", { name: "Findings only" }).click();
  await expect(page).not.toHaveURL(/responsibility=1/);
  await expect(page).not.toHaveURL(/responsibilityStatus/);
  await expectDocumentAlive(page);
});

test("same-route navigation resets the responsibility mode", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/risk-register?responsibility=1");
  await expect(page.locator("#responsibilityStatus")).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Filter findings by status" }),
  ).toHaveCount(0);

  await page.locator('a[href="/risk-register"]').first().click();
  await expect(page).toHaveURL(/\/risk-register$/);
  await expect(page.locator("#responsibilityStatus")).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Filter findings by status" }),
  ).toBeVisible();
});
