import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";

import { signInAsAdmin } from "./helpers";

const ASSESSMENT_TITLE = `E2E Overview Assessment ${Date.now()}`;

test.afterAll(async () => {
  await prisma.assessment.deleteMany({
    where: { title: ASSESSMENT_TITLE },
  });
  await prisma.$disconnect();
});

test("overview cards, scope control and column sorting still work", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/assessments");

  await expect(
    page.getByText("In progress", { exact: true }).first(),
  ).toBeVisible({ timeout: 15000 });

  const scope = page.getByRole("group", {
    name: "Filter assessments by scope",
  });
  await expect(scope.getByRole("button", { name: "All" })).toBeVisible();
  await expect(scope.getByRole("button", { name: "Mine" })).toBeVisible();
  await expect(scope.getByRole("button", { name: "Overdue" })).toBeVisible();

  await page.getByRole("button", { name: "Due", exact: true }).click();
  await expect(page).toHaveURL(/sort=due/);
  await expect(
    page.getByRole("combobox", { name: "Sort assessments" }),
  ).toBeVisible();

  await scope.getByRole("button", { name: "Mine" }).click();
  await expect(page).toHaveURL(/scope=mine/);
  await expect(scope.getByRole("button", { name: "Mine" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("creates an assessment, filters to mine and exports all matches", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/assessments/new");

  const vendorTrigger = page.getByLabel("Vendor");
  await expect(vendorTrigger).toHaveAttribute("type", "button");
  await vendorTrigger.click();
  await page.getByRole("option", { name: "E2E Vendor" }).click();
  await page.getByLabel("Title").fill(ASSESSMENT_TITLE);
  const templateTrigger = page.getByLabel("Questionnaire template");
  await expect(templateTrigger).toHaveAttribute("type", "button");
  await templateTrigger.click();
  await page.getByRole("option", { name: /E2E Template/ }).click();
  await expect(page.getByLabel("Reviewer")).toContainText("E2E Admin");
  await page.getByRole("button", { name: "Create assessment" }).click();
  await page.waitForURL(
    (url) =>
      url.pathname.startsWith("/assessments/") &&
      url.pathname !== "/assessments/new",
    { timeout: 15000 },
  );

  const detailDownloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export CSV" }).click();
  const detailDownload = await detailDownloadPromise;
  const detailPath = await detailDownload.path();
  if (!detailPath) {
    throw new Error("assessment export path missing");
  }
  const detailCsv = readFileSync(detailPath, "utf8");
  expect(detailCsv.startsWith("\uFEFF")).toBe(true);
  expect(detailCsv).toContain("Assessment:");

  await page.goto("/assessments?scope=mine");
  const mineRow = page
    .locator("tbody tr")
    .filter({ hasText: ASSESSMENT_TITLE })
    .first();
  await expect(mineRow).toBeVisible({ timeout: 15000 });

  await page.goto(`/assessments?query=${encodeURIComponent(ASSESSMENT_TITLE)}`);
  await page.waitForLoadState("networkidle");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const download = await downloadPromise;
  const downloadPath = await download.path();
  if (!downloadPath) {
    throw new Error("export download path missing");
  }
  const csv = readFileSync(downloadPath, "utf8");
  expect(csv).toContain('"id"');
  expect(csv).toContain('"title"');
  expect(csv).toContain('"progressPercent"');
  expect(csv).toContain(ASSESSMENT_TITLE);
});
