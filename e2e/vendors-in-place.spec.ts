import { expect, test } from "@playwright/test";

import {
  expectDocumentAlive,
  markDocumentAlive,
  signInAsAdmin,
} from "./helpers";

test("vendor list filters, sorting and clearing update without a document reload", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/vendors");
  await markDocumentAlive(page);

  await page.getByRole("combobox", { name: "Sort vendors" }).click();
  await page.getByRole("option", { name: "Name (Z–A)" }).click();
  await expect(page).toHaveURL(/sort=name-desc/);
  await expectDocumentAlive(page);

  await page.getByRole("combobox", { name: "Filter vendors by tier" }).click();
  await page.getByRole("option", { name: "High" }).click();
  await expect(page).toHaveURL(/tier=HIGH/);
  await expectDocumentAlive(page);

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page).not.toHaveURL(/tier=HIGH/);
  await expectDocumentAlive(page);

  await page.getByRole("button", { name: "Row view" }).click();
  await expect(page.locator("table").first()).toBeVisible();
  await expectDocumentAlive(page);
});

test("the row view keeps the applied vendor filters", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/vendors");

  await page.getByLabel("Search").fill("E2E");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/query=E2E/);
  await expect(page.getByText("E2E Vendor")).toBeVisible();
  await markDocumentAlive(page);

  await page.getByRole("button", { name: "Row view" }).click();
  const table = page.locator("table").first();
  await expect(table).toBeVisible();
  await expect(page).toHaveURL(/query=E2E/);
  await expect(page.getByLabel("Search")).toHaveValue("E2E");
  await expect(table.getByText("E2E Vendor")).toBeVisible();
  await expectDocumentAlive(page);
});
