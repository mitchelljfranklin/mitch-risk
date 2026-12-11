import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";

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

test("rows selector and toolbar paging work without a document reload", async ({
  page,
}) => {
  const prefix = `E2E Paging ${Date.now()}`;
  await prisma.vendor.createMany({
    data: Array.from({ length: 11 }, (_, index) => ({
      name: `${prefix} ${String(index).padStart(2, "0")}`,
      contactEmail: `paging-${Date.now()}-${index}@example.com`,
    })),
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/vendors?query=${encodeURIComponent(prefix)}`);
    await markDocumentAlive(page);

    const toolbar = page.locator("form");
    await expect(page.getByRole("combobox", { name: "Rows" })).toContainText(
      "10",
    );
    await expect(
      toolbar.getByRole("button", { name: "Previous" }),
    ).toBeDisabled();

    await toolbar.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.getByText(`${prefix} 10`)).toBeVisible();
    await expectDocumentAlive(page);

    await toolbar.getByRole("button", { name: "Previous" }).click();
    await expect(page).not.toHaveURL(/page=2/);
    await expect(
      toolbar.getByRole("button", { name: "Previous" }),
    ).toBeDisabled();

    await page.getByRole("combobox", { name: "Rows" }).click();
    await page.getByRole("option", { name: "25", exact: true }).click();
    await expect(page).toHaveURL(/pageSize=25/);
    await expect(toolbar.getByRole("button", { name: "Next" })).toBeDisabled();
    await expectDocumentAlive(page);
  } finally {
    await prisma.vendor.deleteMany({ where: { name: { startsWith: prefix } } });
  }
});
