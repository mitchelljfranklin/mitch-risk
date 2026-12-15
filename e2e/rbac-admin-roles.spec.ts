import { expect, test } from "@playwright/test";

import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from "./global-setup";
import { prisma } from "@/lib/prisma";
import { createUser } from "@/lib/db/users";
import { PERMISSIONS } from "@/lib/permissions";

const ROLE_PREFIX = "E2E Custom Role";
const LANDING_ROLE_PREFIX = "E2E Landing Role";
const LANDING_EMAIL_PREFIX = "e2e-landing-";
const roleName = `${ROLE_PREFIX} ${Date.now()}`;

test.afterAll(async () => {
  await prisma.user.deleteMany({
    where: { email: { startsWith: LANDING_EMAIL_PREFIX } },
  });
  await prisma.role.deleteMany({
    where: { name: { startsWith: LANDING_ROLE_PREFIX } },
  });
  await prisma.role.deleteMany({
    where: { name: { startsWith: ROLE_PREFIX } },
  });
  await prisma.$disconnect();
});

async function signInAsAdmin(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_ADMIN_EMAIL);
  await page.getByLabel("Password").fill(E2E_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
}

test("admin creates a custom role via the slide-over with select-all", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/admin/roles");

  await expect(page.getByRole("button", { name: "New role" })).toBeVisible();

  await page.getByRole("button", { name: "New role" }).click();
  await expect(page.getByLabel("Name")).toBeVisible();

  await page.getByLabel("Name").fill(roleName);
  await page.getByLabel("Select all permissions").click();
  await page.getByRole("button", { name: "Create role" }).click();

  await expect(page.getByText(roleName)).toBeVisible({ timeout: 15000 });
});

test("dashboard stat cards render real (non-zero) counts", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/dashboard");

  const label = page.getByText("Vendors tracked", { exact: true });
  await expect(label).toBeVisible();

  // The value renders above the label and must settle on the real count, not
  // stay at the count-up starting value of 0.
  const value = label.locator("xpath=preceding-sibling::p[1]");
  await expect(value).not.toHaveText(/^0$/);

  const timelineChart = page.locator('[data-slot="chart"][role="img"]').first();
  await expect(timelineChart).toBeVisible();
  await expect(timelineChart).toHaveAttribute("aria-label", /.+/);
});

test("command palette lists admin sections", async ({ page }) => {
  await signInAsAdmin(page);
  await page.keyboard.press("Control+k");
  const search = page.getByPlaceholder("Search pages...");
  await expect(search).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Search pages..." }),
  ).toBeVisible();
  // "Webhooks" was never in the old hardcoded palette list, so this proves
  // the entries are generated from ADMIN_SECTION_GROUPS.
  await search.fill("Webhooks");
  await expect(page.getByText("Webhooks", { exact: true })).toBeVisible();
});

test("a role without vendors:view lands on an accessible page", async ({
  browser,
}) => {
  const suffix = Date.now();
  const role = await prisma.role.create({
    data: {
      name: `${LANDING_ROLE_PREFIX} ${suffix}`,
      description: "assessments-only",
      permissions: [PERMISSIONS.ASSESSMENTS_VIEW, PERMISSIONS.PROFILE_VIEW],
    },
  });
  const email = `${LANDING_EMAIL_PREFIX}${suffix}@example.test`;
  await createUser({
    name: "E2E Landing",
    email,
    password: "landing-password-12345",
    roleId: role.id,
  });

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("landing-password-12345");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/assessments");

    await page.goto("/dashboard");
    await page.waitForURL("**/assessments");
    await expect(page).toHaveURL(/\/assessments$/);
  } finally {
    await context.close();
    await prisma.user.deleteMany({ where: { email } });
    await prisma.role.deleteMany({ where: { id: role.id } });
  }
});
