import { expect, test } from "@playwright/test";

import {
  expectDocumentAlive,
  markDocumentAlive,
  signInAsAdmin,
} from "./helpers";

test("admin log filters update without a document reload", async ({ page }) => {
  await signInAsAdmin(page);

  await page.goto("/admin/audit");
  await markDocumentAlive(page);

  await page.getByLabel("From", { exact: true }).fill("2020-01-01");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/fromDate=2020-01-01/);
  await expectDocumentAlive(page);

  await page.getByRole("combobox", { name: "Audit log page size" }).click();
  await page.getByRole("option", { name: "25", exact: true }).click();
  await expect(page).toHaveURL(/auditPageSize=25/);
  await expectDocumentAlive(page);

  await page.goto("/admin/email-tracking");
  await markDocumentAlive(page);

  await page.getByRole("combobox", { name: "Email log page size" }).click();
  await page.getByRole("option", { name: "25", exact: true }).click();
  await expect(page).toHaveURL(/emailLogPageSize=25/);
  await expectDocumentAlive(page);
});

test("a router refresh keeps the applied audit filter", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/audit");

  await page.getByLabel("From", { exact: true }).fill("2020-01-01");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/fromDate=2020-01-01/);
  await markDocumentAlive(page);

  await page.getByRole("button", { name: "E2E Admin" }).click();
  await page.getByRole("menuitem", { name: "Language" }).hover();
  await page.getByRole("menuitem", { name: "Español" }).click();

  await expect(page).toHaveURL(/fromDate=2020-01-01/);
  await expect(page.locator("#fromDate")).toHaveValue("2020-01-01");
  await expectDocumentAlive(page);
});
