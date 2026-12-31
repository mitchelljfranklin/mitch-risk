import { expect, test } from "@playwright/test";

import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from "./global-setup";
import { prisma } from "@/lib/prisma";
import { createUser } from "@/lib/db/users";
import { PERMISSIONS } from "@/lib/permissions";

import { waitForAppHydrated } from "./helpers";

const ROLE_PREFIX = "E2E Custom Role";
const LANDING_ROLE_PREFIX = "E2E Landing Role";
const LANDING_EMAIL_PREFIX = "e2e-landing-";
const VENDORS_ONLY_ROLE_PREFIX = "E2E Vendors Only Role";
const VENDORS_ONLY_EMAIL_PREFIX = "e2e-vendors-only-";
const NO_PROFILE_ROLE_PREFIX = "E2E No Profile Role";
const NO_PROFILE_EMAIL_PREFIX = "e2e-no-profile-";
const roleName = `${ROLE_PREFIX} ${Date.now()}`;

test.afterAll(async () => {
  await prisma.user.deleteMany({
    where: {
      email: {
        startsWith: LANDING_EMAIL_PREFIX,
      },
    },
  });
  await prisma.user.deleteMany({
    where: { email: { startsWith: VENDORS_ONLY_EMAIL_PREFIX } },
  });
  await prisma.user.deleteMany({
    where: { email: { startsWith: NO_PROFILE_EMAIL_PREFIX } },
  });
  await prisma.role.deleteMany({
    where: { name: { startsWith: LANDING_ROLE_PREFIX } },
  });
  await prisma.role.deleteMany({
    where: { name: { startsWith: VENDORS_ONLY_ROLE_PREFIX } },
  });
  await prisma.role.deleteMany({
    where: { name: { startsWith: NO_PROFILE_ROLE_PREFIX } },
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

  const label = page.getByText("Vendors monitored", { exact: true });
  await expect(label).toBeVisible();

  // The value renders above the label and must settle on the real count, not
  // stay at the count-up starting value of 0.
  const value = label.locator("xpath=preceding-sibling::p[1]");
  await expect(value).not.toHaveText(/^0$/);

  const activityChart = page.locator(
    '[data-slot="chart"][role="img"][aria-label^="Assessments created"]',
  );
  await expect(activityChart).toBeVisible();
  await expect(activityChart).toHaveAttribute("aria-label", /.+/);
});

test("assessment widgets are hidden on dashboard and vendors without assessments:view", async ({
  browser,
}) => {
  const suffix = Date.now();
  const role = await prisma.role.create({
    data: {
      name: `${VENDORS_ONLY_ROLE_PREFIX} ${suffix}`,
      description: "vendors-only",
      permissions: [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.PROFILE_VIEW],
    },
  });
  const email = `${VENDORS_ONLY_EMAIL_PREFIX}${suffix}@example.test`;
  await createUser({
    name: "E2E Vendors Only",
    email,
    password: "vendors-only-password-12345",
    roleId: role.id,
  });

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("vendors-only-password-12345");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard");

    await expect(
      page.getByRole("heading", { name: "Vendor risk overview" }),
    ).toBeVisible();
    await expect(
      page.getByText("Vendors monitored", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Assessments", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Open findings", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      page.getByText("Assessments in flight", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Average score", { exact: true })).toHaveCount(
      0,
    );
    await expect(page.getByText("Risk posture", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      page.getByText("Recent assessments", { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Upcoming reviews", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Coverage", { exact: true })).toHaveCount(0);
    await expect(page.locator('[data-slot="chart"][role="img"]')).toHaveCount(
      0,
    );

    await page.goto("/vendors");
    await expect(
      page.getByText("Total vendors", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Assessed", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Average score", { exact: true })).toHaveCount(
      0,
    );
    await expect(page.getByText("Open findings", { exact: true })).toHaveCount(
      0,
    );

    const vendor = await prisma.vendor.findFirstOrThrow({
      where: { name: "E2E Vendor" },
      select: { id: true, name: true },
    });
    await page.goto(`/vendors/${vendor.id}`);
    await expect(
      page.getByRole("heading", { name: vendor.name }),
    ).toBeVisible();
    await expect(page.getByText("Risk profile", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Vendor profile", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Open findings", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      page.getByText("Assessment history", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Activity", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Assessments" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Findings" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Compare" })).toHaveCount(0);
    await page.goto(`/vendors/${vendor.id}?tab=assessments`);
    await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    const exportResponse = await page.request.get(
      `/api/v1/vendors/${vendor.id}/export`,
    );
    expect(exportResponse.status()).toBe(200);
    const exportCsv = (await exportResponse.text()).replace(/^\uFEFF/, "");
    expect(exportCsv).toContain("Vendor:,");
    expect(exportCsv).toContain("Certifications\n");
    expect(exportCsv).toContain("Customer Responsibility\n");
    expect(exportCsv).not.toContain("Assessments\n");
    expect(exportCsv).not.toContain("Framework Coverage\n");
    expect(exportCsv).not.toContain("Findings\n");
    expect(exportCsv).not.toContain("Open findings:,");
    expect(exportCsv).not.toContain("Trend:,");

    await page.goto("/reports/portfolio");
    await expect(
      page.getByRole("heading", { name: "Portfolio overview" }),
    ).toBeVisible();
    await expect(
      page.getByText("Certificates & contracts", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Download portfolio report as PDF" }),
    ).toBeVisible();
    const pdfResponse = await page.request.get("/api/dashboard/report");
    expect(pdfResponse.status()).toBe(200);
    expect(pdfResponse.headers()["content-type"]).toContain("application/pdf");
    await expect(page.getByText(/Needs attention/)).toHaveCount(0);
    await expect(
      page.getByText("Highest-risk vendors", { exact: true }),
    ).toHaveCount(0);
    await expect(page.locator('[data-slot="chart"][role="img"]')).toHaveCount(
      0,
    );
  } finally {
    await context.close();
    await prisma.user.deleteMany({ where: { email } });
    await prisma.role.deleteMany({ where: { id: role.id } });
  }
});

test("command palette lists admin sections", async ({ page }) => {
  await signInAsAdmin(page);
  await waitForAppHydrated(page);
  const search = page.getByPlaceholder("Search pages...");
  await page.keyboard.press("Control+Shift+k");
  await expect(search).toHaveCount(0);
  await page.keyboard.press("Control+Alt+k");
  await expect(search).toHaveCount(0);
  await page.evaluate(() => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "k",
        ctrlKey: true,
        repeat: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(search).toHaveCount(0);

  await page.keyboard.press("Control+k");
  await expect(search).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Search pages..." }),
  ).toBeVisible();
  // "Webhooks" was never in the old hardcoded palette list, so this proves
  // the entries are generated from ADMIN_SECTION_GROUPS.
  await search.fill("Webhooks");
  await expect(page.getByText("Webhooks", { exact: true })).toBeVisible();

  await page.keyboard.press("Control+k");
  await expect(search).toBeHidden();
  await page.keyboard.press("Control+k");
  await expect(search).toBeVisible();
  await expect(search).toHaveValue("");
});

test("a role without profile:view does not see the profile link", async ({
  browser,
}) => {
  const suffix = Date.now();
  const role = await prisma.role.create({
    data: {
      name: `${NO_PROFILE_ROLE_PREFIX} ${suffix}`,
      description: "no-profile",
      permissions: [PERMISSIONS.VENDORS_VIEW],
    },
  });
  const email = `${NO_PROFILE_EMAIL_PREFIX}${suffix}@example.test`;
  await createUser({
    name: "E2E No Profile",
    email,
    password: "no-profile-password-12345",
    roleId: role.id,
  });

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("no-profile-password-12345");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard");

    await page
      .locator("header")
      .getByRole("button", { name: /E2E No Profile/ })
      .click();
    await expect(
      page.getByRole("menuitem", { name: "Profile", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.locator(
        'header a[href="/profile"], [role="menu"] a[href="/profile"]',
      ),
    ).toHaveCount(0);
  } finally {
    await context.close();
    await prisma.user.deleteMany({ where: { email } });
    await prisma.role.deleteMany({ where: { id: role.id } });
  }
});

test("admin-only role is not offered a dead-end workspace link", async ({
  browser,
}) => {
  const suffix = Date.now();
  const role = await prisma.role.create({
    data: {
      name: `E2E Admin Only Role ${suffix}`,
      description: "admin-only",
      permissions: [PERMISSIONS.AUDIT_VIEW],
    },
  });
  const email = `e2e-admin-only-${suffix}@example.test`;
  await createUser({
    name: "E2E Admin Only",
    email,
    password: "admin-only-password-12345",
    roleId: role.id,
  });

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("admin-only-password-12345");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/admin");
    await expect(
      page.getByRole("heading", { name: "Admin", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Audit log", exact: true }).first(),
    ).toBeVisible();
    await page.goto("/admin/audit");
    await expect(
      page.getByRole("heading", { name: "Audit log", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to workspace" }),
    ).toHaveCount(0);
  } finally {
    await context.close();
    await prisma.user.deleteMany({ where: { email } });
    await prisma.role.deleteMany({ where: { id: role.id } });
  }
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
