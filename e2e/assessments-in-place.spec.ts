import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";

import {
  expectDocumentAlive,
  markDocumentAlive,
  signInAsAdmin,
  waitForAppHydrated,
} from "./helpers";

test("assessment list filters, sorting and scope update without a document reload", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/assessments");
  await markDocumentAlive(page);

  const assessmentHeader = page.getByRole("columnheader", {
    name: "Assessment",
  });
  await expect(assessmentHeader).toHaveAttribute("scope", "col");
  await expect(assessmentHeader).toHaveAttribute("aria-sort", "descending");
  const dueHeader = page.getByRole("columnheader", { name: "Due" });
  await expect(dueHeader).toHaveAttribute("aria-sort", "none");
  await expect(page.getByRole("progressbar").first()).toHaveAttribute(
    "aria-valuenow",
    /\d+/,
  );

  await page.getByRole("button", { name: "Due", exact: true }).click();
  await expect(page).toHaveURL(/sort=due/);
  await expectDocumentAlive(page);
  await expect(dueHeader).toHaveAttribute("aria-sort", "ascending");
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

test("an overlong assessment query resets the input and URL", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/assessments");

  const search = page.getByLabel("Search");
  await search.fill("x".repeat(201));
  await page.getByRole("button", { name: "Filter" }).click();

  await expect(page).toHaveURL(/\/assessments$/);
  await expect(search).toHaveValue("");
});

test("same-route navigation resets the assessment filters", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/assessments?scope=mine");

  const scope = page.getByRole("group", {
    name: "Filter assessments by scope",
  });
  await expect(scope.getByRole("button", { name: "Mine" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.locator('a[href="/assessments"]').first().click();
  await expect(page).toHaveURL(/\/assessments$/);
  await expect(scope.getByRole("button", { name: "All" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("rows selector updates the assessment list in place", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/assessments");
  await markDocumentAlive(page);

  await expect(page.getByRole("combobox", { name: "Rows" })).toContainText(
    "10",
  );
  const toolbar = page
    .locator("form")
    .filter({ has: page.getByRole("combobox", { name: "Rows" }) });
  await expect(
    toolbar.getByRole("button", { name: "Previous" }),
  ).toBeDisabled();

  await page.getByRole("combobox", { name: "Rows" }).click();
  await page.getByRole("option", { name: "25", exact: true }).click();
  await expect(page).toHaveURL(/pageSize=25/);
  await expectDocumentAlive(page);
});

test("clearing a vendor-scoped list returns to all assessments", async ({
  page,
}) => {
  const vendor = await prisma.vendor.findFirst({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  if (!vendor) {
    throw new Error("The seeded test database has no vendors.");
  }

  await signInAsAdmin(page);
  await page.goto(`/assessments?vendorId=${vendor.id}`);
  await markDocumentAlive(page);
  await expect(page.getByText(`Assessments for ${vendor.name}.`)).toBeVisible();

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page).toHaveURL(/\/assessments$/);
  await expectDocumentAlive(page);
  await expect(page.getByText(`Assessments for ${vendor.name}.`)).toHaveCount(
    0,
  );
  await expect(page.getByText("Assessments sent to vendors.")).toBeVisible();
});

test("a failed refresh rolls back the requested filters", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/assessments");
  await waitForAppHydrated(page);

  let failNextAction = true;
  await page.route("**/assessments", async (route) => {
    if (route.request().method() === "POST" && failNextAction) {
      failNextAction = false;
      await route.abort();
      return;
    }
    await route.continue();
  });

  const search = page.getByLabel("Search");
  await search.fill("no-such-assessment");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(
    page
      .getByText(
        "An unexpected error occurred. Please try again or contact support.",
      )
      .first(),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/assessments$/);
  await expect(search).toHaveValue("");

  failNextAction = true;
  const status = page.getByRole("combobox", {
    name: "Filter assessments by status",
  });
  await status.click();
  await page.getByRole("option", { name: "Draft", exact: true }).click();
  await expect(status).toHaveText("All statuses");
  await expect(page).toHaveURL(/\/assessments$/);

  await page.getByRole("combobox", { name: "Rows" }).click();
  await page.getByRole("option", { name: "25", exact: true }).click();
  await expect(page).toHaveURL(/pageSize=25/);
  await expect(page).not.toHaveURL(/status=/);
  await expect(page).not.toHaveURL(/query=/);

  await page
    .getByRole("group", { name: "Filter assessments by scope" })
    .getByRole("button", { name: "Mine" })
    .click();
  await expect(page).toHaveURL(/scope=mine/);
  await expect(page).not.toHaveURL(/query=/);
  await expect(page).not.toHaveURL(/status=/);
});
