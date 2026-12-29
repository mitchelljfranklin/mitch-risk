import { expect, test } from "@playwright/test";

import { convergeSystemRolePermissions, getRoleByName } from "@/lib/db/roles";
import { createUser } from "@/lib/db/users";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

import { signInAsAdmin } from "./helpers";

const USER_NAME = "E2E Menu User";
const USER_EMAIL = `e2e-menu-${Date.now()}@example.test`;

test.beforeAll(async () => {
  await convergeSystemRolePermissions();
  const viewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.VIEWER);
  if (!viewerRole) throw new Error("Viewer role not found");

  await createUser({
    name: USER_NAME,
    email: USER_EMAIL,
    password: "menu-user-password-12345",
    roleId: viewerRole.id,
  });
});

test.afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: USER_EMAIL } });
  await prisma.$disconnect();
});

test("staff account menu disables, enables and deletes a user", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/admin/users");

  const row = page.locator("tbody tr").filter({ hasText: USER_NAME }).first();
  await expect(row).toBeVisible({ timeout: 15000 });

  await row.getByRole("button", { name: "More actions" }).click();
  await expect(
    page.getByRole("menuitem", { name: "Disable sign-in" }),
  ).toBeVisible();
  await page.getByRole("menuitem", { name: "Disable sign-in" }).click();

  const disableDialog = page.getByRole("alertdialog");
  await expect(disableDialog).toBeVisible();
  await disableDialog
    .getByRole("button", { name: "Disable", exact: true })
    .click();
  await expect(row).toContainText("Disabled", { timeout: 15000 });

  await row.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Enable sign-in" }).click();
  await expect(row).toContainText("Invited", { timeout: 15000 });

  await row.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Delete user" }).click();

  const deleteDialog = page.getByRole("alertdialog");
  await expect(deleteDialog).toBeVisible();

  // Clicking the overlay must not open the editor behind the dialog.
  await page.mouse.click(700, 100);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(deleteDialog).toBeVisible();

  const deleteButton = deleteDialog.getByRole("button", {
    name: "Delete",
    exact: true,
  });
  await expect(deleteButton).toBeEnabled({ timeout: 15000 });
  await deleteButton.click();
  await expect(row).toHaveCount(0, { timeout: 15000 });
});
