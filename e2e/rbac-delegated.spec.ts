import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";
import { createUser } from "@/lib/db/users";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { PERMISSIONS } from "@/lib/permissions";

import { waitForAppHydrated } from "./helpers";

const ROLE_PREFIX = "E2E Delegated Role";
const USER_PREFIX = "e2e-delegated-";
const TEMPLATE_PREFIX = "E2E Delegated Template";
const PASSWORD = "delegated-password-12345";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function createActor(permissions: string[]) {
  const suffix = uniqueSuffix();
  const role = await prisma.role.create({
    data: {
      name: `${ROLE_PREFIX} ${suffix}`,
      description: "delegated e2e role",
      permissions,
    },
  });
  const email = `${USER_PREFIX}${suffix}@example.test`;
  await createUser({
    name: `E2E Delegated ${suffix}`,
    email,
    password: PASSWORD,
    roleId: role.id,
  });
  return { roleId: role.id, email };
}

async function removeActor(actor: { roleId: string; email: string }) {
  await prisma.user.deleteMany({ where: { email: actor.email } });
  await prisma.role.deleteMany({ where: { id: actor.roleId } });
}

async function signIn(
  page: import("@playwright/test").Page,
  email: string,
  expectedUrl: string,
) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(expectedUrl);
}

async function createPublishedTemplate(): Promise<string> {
  const suffix = uniqueSuffix();
  const template = await createTemplate({
    name: `${TEMPLATE_PREFIX} ${suffix}`,
    description: "",
  });
  const section = await addSection(template.id, "Section");
  await addQuestion(section.id, {
    text: "Delegated question?",
    helpText: "",
    type: "YES_NO",
    riskWeight: "LOW",
    required: true,
    options: [],
    expectedAnswer: "YES",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
  });
  await publishTemplate(template.id);
  return template.id;
}

test.afterAll(async () => {
  await prisma.user.deleteMany({
    where: { email: { startsWith: USER_PREFIX } },
  });
  await prisma.role.deleteMany({
    where: { name: { startsWith: ROLE_PREFIX } },
  });
  await prisma.template.deleteMany({
    where: { name: { startsWith: TEMPLATE_PREFIX } },
  });
  await prisma.$disconnect();
});

test("a users-only manager is only offered assignable roles", async ({
  browser,
}) => {
  const actor = await createActor([PERMISSIONS.USERS_MANAGE]);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await signIn(page, actor.email, "**/admin");
    await page.goto("/admin/users");
    await page.getByRole("button", { name: "New user" }).click();
    await expect(page.getByLabel("Name")).toBeVisible();

    await page.locator("#new-role").click();
    await expect(
      page.getByRole("option", { name: "Admin", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("option", { name: /E2E Delegated Role/ }).first(),
    ).toBeVisible();
  } finally {
    await context.close();
    await removeActor(actor);
  }
});

test("a users-only manager sees an out-of-scope account as read-only", async ({
  browser,
}) => {
  const actor = await createActor([PERMISSIONS.USERS_MANAGE]);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await signIn(page, actor.email, "**/admin");
    await page.goto("/admin/users");
    const adminRow = page
      .locator("tbody tr")
      .filter({ hasText: "e2e-admin@example.test" })
      .first();
    await expect(adminRow).toBeVisible();
    await adminRow.click();

    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "E2E Admin" }),
    ).toBeVisible();
    await expect(dialog.getByRole("combobox")).toHaveCount(0);
    await expect(
      dialog.getByRole("button", { name: "Disable sign-in" }),
    ).toHaveCount(0);
    await expect(dialog.getByText("Admin", { exact: true })).toBeVisible();
  } finally {
    await context.close();
    await removeActor(actor);
  }
});

test("a roles-only manager only sees permissions they hold", async ({
  browser,
}) => {
  const actor = await createActor([PERMISSIONS.ROLES_MANAGE]);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await signIn(page, actor.email, "**/admin");
    await page.goto("/admin/roles");
    await page.getByRole("button", { name: "New role" }).click();
    await expect(page.getByLabel("Name")).toBeVisible();

    await expect(
      page.getByText("Manage settings", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Manage roles", { exact: true })).toBeVisible();
  } finally {
    await context.close();
    await removeActor(actor);
  }
});

test("a template editor without create cannot start a new version", async ({
  browser,
}) => {
  const templateId = await createPublishedTemplate();
  const actor = await createActor([
    PERMISSIONS.TEMPLATES_VIEW,
    PERMISSIONS.TEMPLATES_EDIT,
  ]);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await signIn(page, actor.email, "**/templates");
    await page.goto(`/templates/${templateId}`);

    await expect(
      page.getByRole("button", { name: "Create new version" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Unpublish" })).toBeVisible();
  } finally {
    await context.close();
    await removeActor(actor);
    await prisma.template.deleteMany({ where: { id: templateId } });
  }
});

test("a template editor without templates:view cannot open question edit routes", async ({
  browser,
}) => {
  const template = await createTemplate({
    name: `${TEMPLATE_PREFIX} No View ${uniqueSuffix()}`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  const question = await addQuestion(section.id, {
    text: "Guarded question?",
    helpText: "",
    type: "YES_NO",
    riskWeight: "LOW",
    required: true,
    options: [],
    expectedAnswer: "YES",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
  });
  const actor = await createActor([
    PERMISSIONS.TEMPLATES_EDIT,
    PERMISSIONS.PROFILE_VIEW,
  ]);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await signIn(page, actor.email, "**/profile");
    await page.goto(`/templates/${template.id}/questions/${question.id}/edit`);
    await expect(page).toHaveURL(/\/profile$/);
    await page.goto(
      `/templates/${template.id}/sections/${section.id}/questions/new`,
    );
    await expect(page).toHaveURL(/\/profile$/);
  } finally {
    await context.close();
    await removeActor(actor);
    await prisma.template.deleteMany({ where: { id: template.id } });
  }
});

test("an assessments-only role cannot see responsibility data", async ({
  browser,
}) => {
  const actor = await createActor([
    PERMISSIONS.ASSESSMENTS_VIEW,
    PERMISSIONS.PROFILE_VIEW,
  ]);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await signIn(page, actor.email, "**/assessments");
    const vendor = await prisma.vendor.findFirst({
      select: { id: true, name: true },
    });
    if (!vendor) {
      throw new Error("The seeded test database has no vendors.");
    }
    await page.goto(`/risk-register?responsibility=1&vendorId=${vendor.id}`);

    await expect(page.locator("#responsibility")).toHaveCount(0);
    await expect(page.locator("#vendorId")).toHaveCount(0);
    await expect(
      page.getByRole("combobox", { name: "Filter findings by vendor" }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Customer Responsibility", { exact: true }),
    ).toHaveCount(0);

    await page.goto(`/assessments?vendorId=${vendor.id}`);
    await expect(page.getByText(`Assessments for ${vendor.name}.`)).toHaveCount(
      0,
    );
    await expect(page.getByText("Assessments sent to vendors.")).toBeVisible();
    await expect(page.locator('tbody a[href^="/vendors/"]')).toHaveCount(0);
  } finally {
    await context.close();
    await removeActor(actor);
  }
});

test("an assessments-create role without vendors:view cannot open vendor catalogues", async ({
  browser,
}) => {
  const actor = await createActor([
    PERMISSIONS.ASSESSMENTS_CREATE,
    PERMISSIONS.PROFILE_VIEW,
  ]);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await signIn(page, actor.email, "**/profile");
    await expect(
      page.getByRole("link", { name: "Self-assessment" }),
    ).toHaveCount(0);
    await waitForAppHydrated(page);
    await page.keyboard.press("Control+k");
    await page.getByPlaceholder("Search pages...").fill("Self-assessment");
    await expect(
      page.getByRole("option", { name: /Self-assessment/ }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.goto("/self-assessment/new");
    await expect(page).toHaveURL(/\/profile$/);
    await page.goto("/assessments/new");
    await expect(page).toHaveURL(/\/profile$/);
    await page.goto("/vendors/bulk-send");
    await expect(page).toHaveURL(/\/profile$/);
  } finally {
    await context.close();
    await removeActor(actor);
  }
});

test("a webhooks-only role sees neither the admin gear nor the admin area", async ({
  browser,
}) => {
  const actor = await createActor([PERMISSIONS.WEBHOOKS_MANAGE]);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await signIn(page, actor.email, "**/no-access");
    await expect(
      page.getByRole("link", { name: "Admin", exact: true }),
    ).toHaveCount(0);

    await page.goto("/admin");
    await page.waitForURL("**/no-access");
  } finally {
    await context.close();
    await removeActor(actor);
  }
});

test("a settings-only role cannot see board-pack health or configuration", async ({
  browser,
}) => {
  const actor = await createActor([PERMISSIONS.SETTINGS_MANAGE]);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await signIn(page, actor.email, "**/admin");
    await expect(
      page.getByRole("link", { name: "General", exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Users", exact: true }),
    ).toHaveCount(0);

    await page.goto("/admin/general");
    const generalRail = page.locator("aside");
    await expect(
      generalRail.getByRole("link", { name: /Appearance/ }),
    ).toBeVisible();
    await expect(generalRail.getByRole("link", { name: /Email/ })).toHaveCount(
      0,
    );
    await expect(
      generalRail.getByRole("link", { name: /Trust Center/ }),
    ).toHaveCount(0);

    await page.goto("/admin/health");
    await expect(
      page.getByRole("heading", { name: "Scheduled jobs" }),
    ).toBeVisible();
    await expect(page.getByText("Scheduled portfolio board pack")).toHaveCount(
      0,
    );

    await page.goto("/admin/scheduling");
    await expect(
      page.getByRole("heading", { name: "Assessment cadence" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Portfolio board pack" }),
    ).toHaveCount(0);
    await expect(page.locator('input[name="boardPackConfigured"]')).toHaveCount(
      0,
    );

    await page.goto("/admin/email-tracking");
    await expect(
      page.getByRole("heading", { name: "Email tracking", level: 1 }),
    ).toBeVisible();
    await expect(page.locator('a[href^="/assessments/"]')).toHaveCount(0);

    await expect(
      page.getByRole("link", { name: "Email", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Templates", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Sign-in", exact: true }),
    ).toHaveCount(0);
    await page.goto("/admin/email");
    await page.waitForURL("**/admin");
    await page.goto("/admin/templates");
    await page.waitForURL("**/admin");
    await page.goto("/admin/sign-in");
    await page.waitForURL("**/admin");
    const previewResponse = await page.request.get(
      "/api/settings/email-preview?templateType=invite",
    );
    expect(previewResponse.status()).toBe(403);
  } finally {
    await context.close();
    await removeActor(actor);
  }
});

test("a security-only role can manage sign-in and email but not general settings", async ({
  browser,
}) => {
  const actor = await createActor([PERMISSIONS.SECURITY_MANAGE]);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await signIn(page, actor.email, "**/admin");
    await page.goto("/admin/email");
    await expect(
      page.getByRole("heading", { name: "Email", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "General", exact: true }),
    ).toHaveCount(0);

    await page.goto("/admin/templates");
    await expect(
      page.getByRole("heading", { name: "Email templates", level: 1 }),
    ).toBeVisible();

    await page.goto("/admin/email");
    await expect(
      page.getByRole("link", { name: "Email templates" }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Email tracking" }),
    ).toHaveCount(0);

    await page.goto("/admin/sign-in");
    await expect(
      page.getByRole("heading", { name: "Sign-in", level: 1 }),
    ).toBeVisible();

    const previewResponse = await page.request.get(
      "/api/settings/email-preview?templateType=invite",
    );
    expect(previewResponse.status()).toBe(200);

    await page.goto("/admin/general");
    await page.waitForURL("**/admin");
  } finally {
    await context.close();
    await removeActor(actor);
  }
});
