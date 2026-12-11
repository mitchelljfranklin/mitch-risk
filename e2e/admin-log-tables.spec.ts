import { expect, test } from "@playwright/test";

import { signInAsAdmin } from "./helpers";

test("admin log filters update without a document reload", async ({ page }) => {
  await signInAsAdmin(page);

  await page.goto("/admin/audit");
  await page.evaluate(() => {
    (window as unknown as { __tableMarker?: string }).__tableMarker = "alive";
  });

  await page.getByLabel("From", { exact: true }).fill("2020-01-01");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/fromDate=2020-01-01/);
  await expect(
    page.evaluate(
      () => (window as unknown as { __tableMarker?: string }).__tableMarker,
    ),
  ).resolves.toBe("alive");

  await page.getByRole("combobox", { name: "Audit log page size" }).click();
  await page.getByRole("option", { name: "25", exact: true }).click();
  await expect(page).toHaveURL(/auditPageSize=25/);
  await expect(
    page.evaluate(
      () => (window as unknown as { __tableMarker?: string }).__tableMarker,
    ),
  ).resolves.toBe("alive");

  await page.goto("/admin/email-tracking");
  await page.evaluate(() => {
    (window as unknown as { __tableMarker?: string }).__tableMarker = "alive";
  });
  await page.getByRole("combobox", { name: "Email log page size" }).click();
  await page.getByRole("option", { name: "25", exact: true }).click();
  await expect(page).toHaveURL(/emailLogPageSize=25/);
  await expect(
    page.evaluate(
      () => (window as unknown as { __tableMarker?: string }).__tableMarker,
    ),
  ).resolves.toBe("alive");
});
