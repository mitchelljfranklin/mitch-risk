import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";

import { signInAsAdmin } from "./helpers";

const ROLE_PREFIX = "E2E Role Actions";
const ROLE_NAME = `${ROLE_PREFIX} ${Date.now()}`;
const COPY_NAME = `${ROLE_NAME} (copy)`;

test.beforeAll(async () => {
  await prisma.role.create({
    data: {
      name: ROLE_NAME,
      description: "Coverage for the role actions menu.",
      permissions: ["vendors:view", "assessments:view", "profile:view"],
    },
  });
});

test.afterAll(async () => {
  await prisma.role.deleteMany({
    where: { name: { startsWith: ROLE_PREFIX } },
  });
  await prisma.$disconnect();
});

test("custom role actions menu edits, duplicates and deletes", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/admin/roles");

  const row = page.locator("tbody tr").filter({ hasText: ROLE_NAME }).first();
  await expect(row).toBeVisible({ timeout: 15000 });

  await row.getByText(ROLE_NAME, { exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveValue(ROLE_NAME);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await row.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();

  const copyRow = page
    .locator("tbody tr")
    .filter({ hasText: COPY_NAME })
    .first();
  await expect(copyRow).toBeVisible({ timeout: 15000 });

  await copyRow.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();

  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();

  // Clicking the overlay must not open the editor behind the dialog.
  await page.mouse.click(700, 100);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(copyRow).toHaveCount(0, { timeout: 15000 });
  await expect(row).toBeVisible();
});

test("the Admin role is locked but can still be duplicated", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/admin/roles");

  const adminRow = page
    .locator("tbody tr")
    .filter({ has: page.getByText("Admin", { exact: true }) })
    .first();
  await expect(adminRow).toBeVisible({ timeout: 15000 });
  await expect(adminRow.getByText("Locked", { exact: true })).toBeVisible();

  await adminRow.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Duplicate" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Edit" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Delete" })).toHaveCount(0);
});

test("keyboard opens the custom role editor from a focused row", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/admin/roles");

  const row = page.locator("tbody tr").filter({ hasText: ROLE_NAME }).first();
  await expect(row).toBeVisible({ timeout: 15000 });
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("system role editor saves changes without changing its locked name", async ({
  page,
}) => {
  const reviewer = await prisma.role.findUniqueOrThrow({
    where: { name: "Reviewer" },
  });
  const originalDescription = reviewer.description;
  const description = `Reviewer E2E ${Date.now()}`;

  try {
    await signInAsAdmin(page);
    await page.goto("/admin/roles");

    const reviewerRow = page
      .locator("tbody tr")
      .filter({ has: page.getByText("Reviewer", { exact: true }) })
      .first();
    await expect(reviewerRow).toBeVisible({ timeout: 15_000 });
    await reviewerRow.getByText("Reviewer", { exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByLabel("Name")).toBeDisabled();
    await page.getByLabel("Description").fill(description);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });

    const updated = await prisma.role.findUniqueOrThrow({
      where: { id: reviewer.id },
    });
    expect(updated.name).toBe("Reviewer");
    expect(updated.description).toBe(description);
  } finally {
    await prisma.role.update({
      where: { id: reviewer.id },
      data: { description: originalDescription },
    });
  }
});

test("system roles offer duplicate but not delete", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/roles");

  const reviewerRow = page
    .locator("tbody tr")
    .filter({ has: page.getByText("Reviewer", { exact: true }) })
    .first();
  await expect(reviewerRow).toBeVisible({ timeout: 15000 });

  await reviewerRow.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Duplicate" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete" })).toHaveCount(0);
});

test("role error toast clears its query parameter and shows repeated errors", async ({
  page,
}) => {
  const suffix = Date.now();
  const blockedRoleName = `${ROLE_PREFIX} Blocked ${suffix}`;
  const blockedEmail = `e2e-role-flash-${suffix}@example.test`;
  let blockedRoleId: string | undefined;

  try {
    const blockedRole = await prisma.role.create({
      data: {
        name: blockedRoleName,
        description: "Assigned role that cannot be deleted.",
        permissions: ["vendors:view"],
      },
    });
    blockedRoleId = blockedRole.id;
    await prisma.user.create({
      data: {
        email: blockedEmail,
        name: "Blocked Role User",
        passwordHash: "not-used",
        roleId: blockedRole.id,
      },
    });

    await signInAsAdmin(page);
    await page.goto("/admin/roles?roleError=First%20role%20error");

    await expect(page.getByText("First role error")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page).not.toHaveURL(/roleError=/);

    const row = page
      .locator("tbody tr")
      .filter({ hasText: blockedRoleName })
      .first();
    await expect(row).toBeVisible({ timeout: 15_000 });

    async function attemptBlockedDelete() {
      await row.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Delete", exact: true }).click();
      await expect(page.getByText(/Could not delete the role/)).toBeVisible({
        timeout: 15_000,
      });
      await expect(page).not.toHaveURL(/roleError=/);
    }

    await attemptBlockedDelete();
    await expect(page.getByText(/Could not delete the role/)).toBeHidden({
      timeout: 15_000,
    });
    await attemptBlockedDelete();
  } finally {
    await prisma.user.deleteMany({ where: { email: blockedEmail } });
    if (blockedRoleId) {
      await prisma.role.deleteMany({ where: { id: blockedRoleId } });
    }
  }
});
