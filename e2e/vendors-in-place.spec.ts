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

  await expect(page.getByText("Total vendors", { exact: true })).toBeVisible();
  await expect(page.getByText("Assessed", { exact: true })).toBeVisible();
  await expect(page.getByText("Average score", { exact: true })).toBeVisible();
  await expect(page.getByText("Open findings", { exact: true })).toBeVisible();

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

test("an overlong vendor query resets the input and URL", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/vendors");

  const search = page.getByLabel("Search");
  await search.fill("x".repeat(201));
  await page.getByRole("button", { name: "Filter" }).click();

  await expect(page).toHaveURL(/\/vendors$/);
  await expect(search).toHaveValue("");
});

test("bulk-send vendor search has an accessible name", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/vendors/bulk-send");

  await page.getByRole("combobox", { name: "Template" }).click();
  await page.getByRole("option").first().click();
  await page.getByRole("button", { name: /Next/ }).click();

  await expect(
    page.getByRole("textbox", { name: "Filter vendors..." }),
  ).toBeVisible();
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
  const timestamp = Date.now();
  const prefix = `E2E Paging ${timestamp}`;
  await prisma.vendor.createMany({
    data: Array.from({ length: 11 }, (_, index) => ({
      name: `${prefix} ${String(index).padStart(2, "0")}`,
      contactEmail: `paging-${timestamp}-${index}@example.com`,
    })),
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/vendors?query=${encodeURIComponent(prefix)}`);
    await markDocumentAlive(page);

    const toolbar = page
      .locator("form")
      .filter({ has: page.getByRole("combobox", { name: "Rows" }) });
    await expect(page.getByRole("combobox", { name: "Rows" })).toContainText(
      "10",
    );
    await expect(
      toolbar.getByRole("button", { name: "Previous" }),
    ).toBeDisabled();

    await toolbar.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.getByText(`${prefix} 10`)).toBeVisible();
    await expect(
      toolbar.getByRole("button", { name: "Previous" }),
    ).toBeEnabled();
    await expectDocumentAlive(page);

    await page.getByRole("combobox", { name: "Rows" }).click();
    await page.getByRole("option", { name: "25", exact: true }).click();
    await expect(page).not.toHaveURL(/page=2/);
    await expect(page).toHaveURL(/pageSize=25/);
    await expect(
      page.locator('a[href^="/vendors/"][href*="back="]'),
    ).toHaveCount(11);
    await expect(toolbar.getByRole("button", { name: "Next" })).toBeDisabled();
    await expectDocumentAlive(page);

    const cardHref = await page
      .locator('a[href^="/vendors/"][href*="back="]')
      .first()
      .getAttribute("href");
    expect(cardHref).toContain("pageSize%3D25");
  } finally {
    await prisma.vendor.deleteMany({ where: { name: { startsWith: prefix } } });
  }
});
