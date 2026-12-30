import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";
import { createUser } from "@/lib/db/users";
import { PERMISSIONS } from "@/lib/permissions";

const ROLE_PREFIX = "E2E Template Import Role";
const USER_PREFIX = "e2e-template-import-";
const TEMPLATE_PREFIX = "E2E Template Import";
const PASSWORD = "template-import-password-12345";

test.afterAll(async () => {
  await prisma.template.deleteMany({
    where: { name: { startsWith: TEMPLATE_PREFIX } },
  });
  await prisma.user.deleteMany({
    where: { email: { startsWith: USER_PREFIX } },
  });
  await prisma.role.deleteMany({
    where: { name: { startsWith: ROLE_PREFIX } },
  });
  await prisma.$disconnect();
});

test("create-only template import confirms success and resets without navigation", async ({
  browser,
}) => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const role = await prisma.role.create({
    data: {
      name: `${ROLE_PREFIX} ${suffix}`,
      description: "create-only template import",
      permissions: [PERMISSIONS.TEMPLATES_CREATE, PERMISSIONS.PROFILE_VIEW],
    },
  });
  const email = `${USER_PREFIX}${suffix}@example.test`;
  await createUser({
    name: `E2E Template Importer ${suffix}`,
    email,
    password: PASSWORD,
    roleId: role.id,
  });
  const templateName = `${TEMPLATE_PREFIX} ${suffix}`;
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/profile");

    await page.goto("/templates/import");
    const templateJson = JSON.stringify({
      name: templateName,
      sections: [
        {
          title: "General",
          questions: [
            {
              text: "Do you enforce MFA?",
              type: "YES_NO",
              riskWeight: "MEDIUM",
              required: true,
            },
          ],
        },
      ],
    });
    await page.locator("#file").setInputFiles({
      name: "template.json",
      mimeType: "application/json",
      buffer: Buffer.from(templateJson),
    });
    await expect(page.getByText(templateName)).toBeVisible();
    await page.getByRole("button", { name: /Next/ }).click();
    await page.getByRole("button", { name: "Import template" }).click();

    await expect(page).toHaveURL(/\/templates\/import$/);
    const reviewRegion = page.getByRole("region", { name: "Step 2: Review" });
    await expect(reviewRegion.getByRole("status")).toContainText(
      `Imported "${templateName}" as a new DRAFT.`,
    );
    await expect(
      page.getByRole("button", { name: "Import another file" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Import template" }),
    ).toHaveCount(0);
    expect(await prisma.template.count({ where: { name: templateName } })).toBe(
      1,
    );

    await page.getByRole("button", { name: "Import another file" }).click();
    await expect(page.getByLabel("JSON file")).toBeVisible();
    expect(await prisma.template.count({ where: { name: templateName } })).toBe(
      1,
    );
  } finally {
    await context.close();
    await prisma.template.deleteMany({ where: { name: templateName } });
    await prisma.user.deleteMany({ where: { email } });
    await prisma.role.deleteMany({ where: { id: role.id } });
  }
});
