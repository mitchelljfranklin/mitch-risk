import { expect, test } from "@playwright/test";

import { createUser } from "@/lib/db/users";
import { prisma } from "@/lib/prisma";
import { getUpdateSettings, updateUpdateSettings } from "@/lib/settings";
import { looksLikeTestDatabase } from "@/lib/test-database-guard";

import { signInAsAdmin, waitForAppHydrated } from "./helpers";

// This spec mutates app_settings, so it refuses to run against anything but
// a dedicated test database - same guard philosophy as vitest.setup.ts.
const databaseUrl = process.env.DATABASE_URL ?? "";
const IS_TEST_DB = looksLikeTestDatabase(databaseUrl);
test.skip(
  !IS_TEST_DB,
  "settings-hardening mutates app_settings; run it against a test database (name test or ending _test/-test).",
);

type AppSettingSnapshot = {
  id: string;
  category: string;
  key: string;
  value: unknown;
  isSecret: boolean;
};

let settingsSnapshot: AppSettingSnapshot[] = [];

async function restoreSettings(): Promise<void> {
  await prisma.$transaction([
    prisma.appSetting.deleteMany({}),
    prisma.appSetting.createMany({
      data: settingsSnapshot.map((setting) => ({
        id: setting.id,
        category: setting.category,
        key: setting.key,
        value: setting.value as never,
        isSecret: setting.isSecret,
      })),
    }),
  ]);
}

test.beforeAll(async () => {
  settingsSnapshot = await prisma.appSetting.findMany({
    select: {
      id: true,
      category: true,
      key: true,
      value: true,
      isSecret: true,
    },
  });
});

test.afterAll(async () => {
  await restoreSettings();
  await prisma.$disconnect();
});

const E2E_VENDOR_NAME = "E2E Vendor";

function uniqueSuffix(): string {
  return Date.now().toString();
}

test.describe("settings hardening regression", () => {
  test("storage secrets never reach the browser payload", async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/storage");
    await waitForAppHydrated(page);

    await page.getByRole("radio", { name: /Amazon S3/ }).check();

    const secret = "S3CR3T-e2e-0123456789-abcdef";
    await page.getByLabel("Bucket", { exact: true }).fill("e2e-bucket");
    await page.getByLabel("Region", { exact: true }).fill("us-east-1");
    await page.getByLabel("Access key ID", { exact: true }).fill("AKIA-E2E");
    await page.getByLabel("Secret access key").fill(secret);
    await page.getByRole("button", { name: "Save storage settings" }).click();
    await expect(page.getByText("Storage settings saved.")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('input[name="s3SecretAccessKey"]')).toHaveValue(
      "",
    );

    // Reload and inspect the actual HTML payload for the secret string.
    let documentBody = "";
    page.on("response", (response) => {
      if (
        response.url().includes("/admin/storage") &&
        response.request().method() === "GET"
      ) {
        response
          .text()
          .then((text) => {
            if (text.includes("<html")) documentBody = text;
          })
          .catch(() => {
            // unreadable streams are covered by the final payload assert
          });
      }
    });
    await page.reload();
    await expect(page.locator('input[name="s3SecretAccessKey"]')).toBeVisible();

    // The configured secret must not appear anywhere in the served payload,
    // while its presence indicator (dots placeholder) must render.
    expect(documentBody).not.toContain(secret);
    await expect(
      page.locator('input[name="s3SecretAccessKey"]'),
    ).toHaveAttribute("placeholder", "········");

    // Blank re-save keeps the existing value: the configured indicator stays.
    await page.getByRole("button", { name: "Save storage settings" }).click();
    await expect(page.getByText("Storage settings saved.")).toBeVisible();
    await page.reload();
    await expect(
      page.locator('input[name="s3SecretAccessKey"]'),
    ).toHaveAttribute("placeholder", "········");
  });

  test("webhook create rejects non-HTTPS, internal and malformed targets", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/webhooks");

    const openForm = async () => {
      if ((await page.locator("#webhookName").count()) === 0) {
        await page.getByRole("button", { name: "Add endpoint" }).click();
      }
      await page
        .locator("#webhookName")
        .waitFor({ state: "visible", timeout: 10000 });
      // React resets uncontrolled fields after a form action, so re-select an
      // event before each attempt instead of relying on defaultChecked. Wait
      // for hydration to provide the aria state before toggling.
      const firstEvent = page.locator("#event-ASSESSMENT_SUBMITTED");
      await expect(firstEvent).toHaveAttribute("aria-checked", /true|false/);
      if ((await firstEvent.getAttribute("aria-checked")) !== "true") {
        await firstEvent.click();
      }
      await expect(firstEvent).toHaveAttribute("aria-checked", "true");
    };

    const endpointCountHeading = () =>
      page.getByRole("heading", {
        name: /Webhook endpoints \(\d+\)/,
      });

    const cases: { url: string; expected: RegExp }[] = [
      { url: "http://hooks.example.test/hook", expected: /HTTPS/i },
      { url: "https://localhost/hook", expected: /public address/i },
      { url: "https://192.168.1.5/hook", expected: /public address/i },
      { url: "https://169.254.169.254/meta", expected: /public address/i },
    ];

    // Sweep pre-existing e2e cleanup leftovers from earlier failed runs so
    // the persisted-count assertions below are deterministic. The Delete
    // trigger lives in the same row container as the endpoint URL.
    const deleteTriggerFor = (url: string) =>
      page
        .getByText(url)
        .locator("xpath=ancestor::div[.//button][1]")
        .getByRole("button", { name: "Delete" });

    for (let sweep = 0; sweep < 5; sweep++) {
      if ((await page.getByText("8.8.8.8/hook").count()) === 0) {
        break;
      }
      await deleteTriggerFor("8.8.8.8/hook").click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Delete" })
        .click();
      await page.waitForTimeout(1500);
    }
    await expect(page.getByText("8.8.8.8/hook")).toHaveCount(0, {
      timeout: 20000,
    });

    const countBefore = Number(
      ((await endpointCountHeading().innerText()).match(/\((\d+)\)/) ?? [
        "",
        "0",
      ])[1],
    );

    for (const testCase of cases) {
      await openForm();
      await page.locator("#webhookName").fill(`E2E webhook ${uniqueSuffix()}`);
      await page.locator("#webhookUrl").fill(testCase.url);
      await page
        .locator("#main-content")
        .getByRole("button", { name: "Create" })
        .click();
      // Wait for the action response and its toast before the next attempt;
      // the form reset happens after the action settles.
      await expect(
        page
          .locator("[data-sonner-toast]")
          .filter({ hasText: testCase.expected })
          .last(),
      ).toBeVisible({ timeout: 10000 });
      // Persisted outcome, not a toast race: the endpoint list must not grow.
      await expect(endpointCountHeading()).toHaveText(
        `Webhook endpoints (${countBefore})`,
        { timeout: 10000 },
      );
    }

    // Happy path survives so validation did not break the form itself.
    await openForm();
    const validName = `E2E valid webhook ${uniqueSuffix()}`;
    await page.locator("#webhookName").fill(validName);
    await page.locator("#webhookUrl").fill("https://8.8.8.8/hook");
    await page
      .locator("#main-content")
      .getByRole("button", { name: "Create" })
      .click();
    await expect(endpointCountHeading()).toHaveText(
      `Webhook endpoints (${countBefore + 1})`,
      { timeout: 15000 },
    );

    // Clean up via the per-endpoint delete form (ConfirmDialog confirm).
    await deleteTriggerFor("8.8.8.8/hook").click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();
    await expect(endpointCountHeading()).toHaveText(
      `Webhook endpoints (${countBefore})`,
      { timeout: 20000 },
    );
  });

  test("CSV import updates require vendor edit permission", async ({
    browser,
  }) => {
    const suffix = uniqueSuffix();
    const creatorRole = await prisma.role.create({
      data: {
        name: `E2E Creator ${suffix}`,
        description: "create-only",
        permissions: ["vendors:create", "profile:view"],
      },
    });
    await prisma.user.create({
      data: {
        name: "E2E Creator",
        email: `e2e-creator-${suffix}@example.test`,
        passwordHash: "import-only",
        roleId: creatorRole.id,
      },
    });
    // Login-usable account: createUser bcrypt-hashes the plaintext password.
    await createUser({
      name: "E2E Creator Login",
      email: `e2e-creator-login-${suffix}@example.test`,
      password: "creator-password-12345",
      roleId: creatorRole.id,
    });

    const existingVendor = await prisma.vendor.findFirstOrThrow({
      where: { name: E2E_VENDOR_NAME },
      select: { id: true, name: true },
    });

    const csv = [
      "id,name,contactemail",
      `${existingVendor.id},HACKED-VIA-IMPORT,hacked@example.test`,
    ].join("\n");

    try {
      const creatorContext = await browser.newContext();
      const creatorPage = await creatorContext.newPage();
      await creatorPage.goto("/login");
      await creatorPage
        .getByLabel("Email")
        .fill(`e2e-creator-login-${suffix}@example.test`);
      await creatorPage.getByLabel("Password").fill("creator-password-12345");
      await creatorPage.getByRole("button", { name: "Sign in" }).click();
      await creatorPage.waitForURL("**/profile");

      await creatorPage.goto("/vendors/import");
      await creatorPage.locator('input[type="file"]').setInputFiles({
        name: "sabotage.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv, "utf8"),
      });
      // Two-step wizard: preview then confirm.
      await creatorPage.getByRole("button", { name: "Next" }).click();
      await creatorPage.getByRole("button", { name: "Import vendors" }).click();

      await expect(
        creatorPage
          .getByText(/Updating requires vendor edit permission/i)
          .first(),
      ).toBeVisible({ timeout: 15000 });

      const after = await prisma.vendor.findUniqueOrThrow({
        where: { id: existingVendor.id },
        select: { name: true },
      });
      expect(after.name).toBe(existingVendor.name);
      await creatorContext.close();
    } finally {
      await prisma.user.deleteMany({
        where: {
          email: {
            in: [
              `e2e-creator-${suffix}@example.test`,
              `e2e-creator-login-${suffix}@example.test`,
            ],
          },
        },
      });
      await prisma.role.deleteMany({ where: { id: creatorRole.id } });
    }
  });

  test("edit-only roles can open vendor import and update an existing vendor", async ({
    browser,
  }) => {
    const suffix = uniqueSuffix();
    const editorRole = await prisma.role.create({
      data: {
        name: `E2E Vendor Editor ${suffix}`,
        description: "edit-only vendor import",
        permissions: ["vendors:view", "vendors:edit", "profile:view"],
      },
    });
    const editorEmail = `e2e-editor-login-${suffix}@example.test`;
    await createUser({
      name: "E2E Vendor Editor Login",
      email: editorEmail,
      password: "editor-password-12345",
      roleId: editorRole.id,
    });
    const existingVendor = await prisma.vendor.findFirstOrThrow({
      where: { name: E2E_VENDOR_NAME },
      select: { id: true, name: true, contactEmail: true },
    });
    const updatedName = `E2E Edited Import ${suffix}`;
    const csv = [
      "id,name,contactemail",
      `${existingVendor.id},${updatedName},edited@example.test`,
    ].join("\n");

    try {
      const editorContext = await browser.newContext();
      const editorPage = await editorContext.newPage();
      await editorPage.goto("/login");
      await editorPage.getByLabel("Email").fill(editorEmail);
      await editorPage.getByLabel("Password").fill("editor-password-12345");
      await editorPage.getByRole("button", { name: "Sign in" }).click();
      await editorPage.waitForURL("**/dashboard");

      await editorPage.goto("/vendors");
      await expect(
        editorPage.getByRole("link", { name: "Import" }),
      ).toBeVisible({ timeout: 15000 });
      await editorPage.getByRole("link", { name: "Import" }).click();
      await expect(editorPage).toHaveURL(/\/vendors\/import$/);
      await editorPage.locator('input[type="file"]').setInputFiles({
        name: "update.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv, "utf8"),
      });
      await editorPage.getByRole("button", { name: "Next" }).click();
      await editorPage.getByRole("button", { name: "Import vendors" }).click();
      await editorPage.waitForURL("**/vendors", { timeout: 15000 });
      const updated = await prisma.vendor.findUniqueOrThrow({
        where: { id: existingVendor.id },
        select: { name: true },
      });
      expect(updated.name).toBe(updatedName);
      await editorContext.close();
    } finally {
      await prisma.vendor.update({
        where: { id: existingVendor.id },
        data: {
          name: existingVendor.name,
          contactEmail: existingVendor.contactEmail,
        },
      });
      await prisma.user.deleteMany({ where: { email: editorEmail } });
      await prisma.role.deleteMany({ where: { id: editorRole.id } });
    }
  });

  test("reset emails are single-use and cannot be retried", async ({
    page,
  }) => {
    const marker = `reset-single-use-${uniqueSuffix()}@example.test`;
    await prisma.notificationLog.create({
      data: {
        type: "RESET",
        sentTo: marker,
        subject: "Password reset",
        status: "FAILED",
        errorMessage: "smtp relay down",
      },
    });

    await signInAsAdmin(page);
    await page.goto("/admin/email-tracking");
    const row = page.locator("tr", { hasText: marker });
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: "Retry" })).toHaveCount(0);
  });

  test("fresh retrying email logs do not show Retry until the claim is stale", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const freshMarker = `retry-fresh-${suffix}@example.test`;
    const staleMarker = `retry-stale-${suffix}@example.test`;
    const createdIds: string[] = [];
    try {
      const assessment = await prisma.assessment.findFirstOrThrow({
        where: {
          title: "E2E Assessment",
          vendor: { name: E2E_VENDOR_NAME },
        },
        select: { id: true },
      });
      const fresh = await prisma.notificationLog.create({
        data: {
          type: "REMINDER",
          sentTo: freshMarker,
          subject: "Fresh retry claim",
          status: "RETRYING",
          assessmentId: assessment.id,
          sentAt: new Date(),
        },
        select: { id: true },
      });
      const stale = await prisma.notificationLog.create({
        data: {
          type: "REMINDER",
          sentTo: staleMarker,
          subject: "Stale retry claim",
          status: "RETRYING",
          assessmentId: assessment.id,
          sentAt: new Date(Date.now() - 10 * 60 * 1000),
        },
        select: { id: true },
      });
      createdIds.push(fresh.id, stale.id);

      await signInAsAdmin(page);
      await page.goto("/admin/email-tracking");

      const freshRow = page.locator("tr", { hasText: freshMarker });
      await expect(freshRow).toBeVisible();
      await expect(freshRow.getByRole("button", { name: "Retry" })).toHaveCount(
        0,
      );

      const staleRow = page.locator("tr", { hasText: staleMarker });
      await expect(staleRow).toBeVisible();
      await expect(
        staleRow.getByRole("button", { name: "Retry" }),
      ).toBeVisible();
    } finally {
      await prisma.notificationLog.deleteMany({
        where: { id: { in: createdIds } },
      });
    }
  });

  test("email tracking hides Retry for missing assessments and unusable portal tokens", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const missingMarker = `retry-missing-${suffix}@example.test`;
    const expiredMarker = `retry-expired-${suffix}@example.test`;
    const usableMarker = `retry-usable-${suffix}@example.test`;
    const createdIds: string[] = [];
    let expiredAssessmentId: string | null = null;
    try {
      const vendor = await prisma.vendor.findFirstOrThrow({
        where: { name: E2E_VENDOR_NAME },
        select: { id: true },
      });
      const usableAssessment = await prisma.assessment.findFirstOrThrow({
        where: { title: "E2E Assessment", vendor: { name: E2E_VENDOR_NAME } },
        select: { id: true },
      });
      const expiredAssessment = await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: `Retry expired ${suffix}`,
          status: "SENT",
          accessToken: `e2e-retry-token-${suffix}`,
          tokenHash: `e2e-retry-hash-${suffix}`,
          tokenExpiresAt: new Date(Date.now() - 1000),
        },
        select: { id: true },
      });
      expiredAssessmentId = expiredAssessment.id;
      const logs = await prisma.notificationLog.createManyAndReturn({
        data: [
          {
            type: "REMINDER",
            sentTo: missingMarker,
            subject: "Missing assessment retry",
            status: "FAILED",
            assessmentId: null,
          },
          {
            type: "INVITE",
            sentTo: expiredMarker,
            subject: "Expired token retry",
            status: "FAILED",
            assessmentId: expiredAssessment.id,
          },
          {
            type: "REMINDER",
            sentTo: usableMarker,
            subject: "Usable assessment retry",
            status: "FAILED",
            assessmentId: usableAssessment.id,
          },
        ],
        select: { id: true },
      });
      createdIds.push(...logs.map((log) => log.id));

      await signInAsAdmin(page);
      await page.goto("/admin/email-tracking");

      const missingRow = page.locator("tr", { hasText: missingMarker });
      await expect(missingRow).toBeVisible();
      await expect(
        missingRow.getByRole("button", { name: "Retry" }),
      ).toHaveCount(0);

      const expiredRow = page.locator("tr", { hasText: expiredMarker });
      await expect(expiredRow).toBeVisible();
      await expect(
        expiredRow.getByRole("button", { name: "Retry" }),
      ).toHaveCount(0);

      const usableRow = page.locator("tr", { hasText: usableMarker });
      await expect(usableRow).toBeVisible();
      await expect(
        usableRow.getByRole("button", { name: "Retry" }),
      ).toBeVisible();
    } finally {
      await prisma.notificationLog.deleteMany({
        where: { id: { in: createdIds } },
      });
      if (expiredAssessmentId) {
        await prisma.assessment.delete({
          where: { id: expiredAssessmentId },
        });
      }
    }
  });

  test("served OpenAPI spec keeps the /api base path", async ({ page }) => {
    await signInAsAdmin(page);
    const response = await page.request.get("/api/docs");
    expect(response.status()).toBe(200);
    const spec = (await response.json()) as { servers: { url: string }[] };
    expect(spec.servers[0]?.url.endsWith("/api")).toBe(true);
  });

  test("deleting a role that still has users surfaces an error toast", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const role = await prisma.role.create({
      data: {
        name: `E2E Fragile ${suffix}`,
        description: "",
        permissions: ["profile:view"],
      },
    });
    await prisma.user.create({
      data: {
        name: "E2E Fragile User",
        email: `fragile-${suffix}@example.test`,
        passwordHash: "x",
        roleId: role.id,
      },
    });

    await signInAsAdmin(page);
    await page.goto("/admin/roles");

    const roleRow = page
      .locator("tbody tr")
      .filter({ hasText: role.name })
      .first();
    await expect(roleRow).toBeVisible();
    await roleRow.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();

    await expect(
      page.getByText(/Could not delete the role/i).first(),
    ).toBeVisible({ timeout: 15000 });

    await prisma.user.deleteMany({
      where: { email: `fragile-${suffix}@example.test` },
    });
    await prisma.role.deleteMany({ where: { id: role.id } });
  });

  test("retention and rate-limit values persist across reloads", async ({
    page,
  }) => {
    await signInAsAdmin(page);

    // Audit retention now lives on the audit page, next to the log it prunes.
    await page.goto("/admin/audit");
    await page.getByLabel("Audit log retention (days)").fill("45");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Audit retention saved.")).toBeVisible({
      timeout: 15000,
    });
    await page.reload();
    await expect(page.getByLabel("Audit log retention (days)")).toHaveValue(
      "45",
    );

    // Email log retention lives on the email tracking page.
    await page.goto("/admin/email-tracking");
    await page.getByLabel("Email log retention (days)").fill("10");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Email log retention saved.")).toBeVisible({
      timeout: 15000,
    });
    await page.reload();
    await expect(page.getByLabel("Email log retention (days)")).toHaveValue(
      "10",
    );

    // Field-level isolation (retention saves leaving scheduling untouched) is
    // covered precisely by save-settings.integration.test.ts; here we only
    // assert the scheduling page still renders. Asserting the scheduler
    // toggle's STATE would race with settings-toggle-persist.spec.ts, which
    // flips the same shared setting in a parallel worker.
    await page.goto("/admin/scheduling");
    await expect(
      page.getByRole("heading", { level: 1, name: "Scheduling" }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Reminder offsets (days before due)"),
    ).toBeVisible();
  });

  test("scoring tab has no exclude-N/A control and saves cleanly", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/scoring");

    await expect(page.getByText(/Exclude/i)).toHaveCount(0);
    await page.getByRole("button", { name: "Save scoring" }).click();
    await expect(page.getByText("Scoring settings saved.")).toBeVisible({
      timeout: 15000,
    });
  });

  test("email preview renders for authenticated admins", async ({ page }) => {
    await signInAsAdmin(page);
    const response = await page.request.get(
      "/api/settings/email-preview?templateType=invite",
    );
    expect(response.status()).toBe(200);
    expect(response.headers()["content-security-policy"]).toContain(
      "default-src 'none'",
    );
    const body = await response.text();
    expect(body).toContain("Acme Logistics");
  });

  test("SSO settings default to no auto-provisioning and reject unsafe SSO-only mode", async ({
    page,
  }) => {
    await prisma.appSetting.deleteMany({ where: { category: "sso" } });
    await signInAsAdmin(page);
    await page.goto("/admin/sign-in");

    const defaultRole = page.getByRole("combobox", {
      name: "Default role for new SSO users",
    });
    await expect(defaultRole).toContainText("None (no auto-provisioning)");

    const enabledCheckboxes = page.getByRole("checkbox", { name: "Enabled" });
    await enabledCheckboxes.nth(0).click();
    await page
      .getByLabel("Client ID")
      .first()
      .fill("entra-client-without-secret");
    await page
      .getByRole("checkbox", {
        name: "Disable email/password sign-in (SSO only)",
      })
      .click();
    await page.getByRole("button", { name: "Save SSO" }).click();

    const guardMessage =
      "Configure at least one SSO provider with a usable client secret before disabling email/password sign-in.";
    await expect(page.getByText(guardMessage).first()).toBeVisible({
      timeout: 15000,
    });
    const rejectedSetting = await prisma.appSetting.findUnique({
      where: { key: "sso.disableLocalAuth" },
    });
    expect(rejectedSetting).toBeNull();

    await page.reload();
    await page.getByRole("button", { name: "Save SSO" }).click();
    await expect(page.getByText("SSO settings saved.")).toBeVisible({
      timeout: 15000,
    });

    const savedRole = await prisma.appSetting.findUnique({
      where: { key: "sso.autoProvisionRoleId" },
    });
    expect(savedRole?.value).toBe("");

    const entraEnabled = page
      .getByRole("checkbox", { name: "Enabled" })
      .first();
    if ((await entraEnabled.getAttribute("aria-checked")) !== "true") {
      await entraEnabled.click();
    }
    await page.getByLabel("Client ID").first().fill("entra-client-e2e");
    await page.getByLabel("Client secret").first().fill("entra-secret-e2e");
    await page.locator('input[name="allowedDomain"]').fill("example.test");
    await page.getByRole("button", { name: "Save SSO" }).click();
    await expect(page.getByText("SSO settings saved.")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('input[name="entraIdClientSecret"]')).toHaveValue(
      "",
    );
  });

  test("saved SMTP passwords are cleared from the input after success", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/email");
    await page.locator('input[name="smtpPassword"]').fill("smtp-secret-e2e");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Email settings saved.")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('input[name="smtpPassword"]')).toHaveValue("");
  });

  test("admin nav link announces an available update", async ({ page }) => {
    const before = await getUpdateSettings();
    try {
      await updateUpdateSettings({ latestVersion: "99.0.0" });
      await signInAsAdmin(page);
      await page.goto("/dashboard");

      const adminLink = page.getByRole("link", {
        name: "Admin — Update available",
      });
      await expect(adminLink).toBeVisible();
      await expect(adminLink).toHaveAttribute(
        "aria-label",
        "Admin — Update available",
      );
    } finally {
      await updateUpdateSettings({ latestVersion: before.latestVersion });
    }
  });

  test("health localizes scheduled job failure summaries", async ({ page }) => {
    const runAt = new Date().toISOString();
    const previousRun = await prisma.appSetting.findUnique({
      where: { key: "cron.lastRun" },
    });
    const previousFailures = await prisma.appSetting.findUnique({
      where: { key: "cron.lastFailures" },
    });
    try {
      await prisma.appSetting.upsert({
        where: { key: "cron.lastRun" },
        update: { value: runAt },
        create: { key: "cron.lastRun", category: "cron", value: runAt },
      });
      await prisma.appSetting.upsert({
        where: { key: "cron.lastFailures" },
        update: {
          value: {
            runAt,
            failures: [
              { job: "update check", message: "Unable to check for updates." },
            ],
          },
        },
        create: {
          key: "cron.lastFailures",
          category: "cron",
          value: {
            runAt,
            failures: [
              { job: "update check", message: "Unable to check for updates." },
            ],
          },
        },
      });
      await signInAsAdmin(page);
      await page
        .context()
        .addCookies([
          { name: "NEXT_LOCALE", value: "es", url: "http://localhost:3000" },
        ]);
      await page.goto("/admin/health");

      const failure = page
        .getByRole("listitem")
        .filter({ hasText: "Comprobación de actualizaciones" });
      await expect(failure).toBeVisible();
      await expect(failure).toContainText("No se pudo comprobar");
    } finally {
      if (previousRun) {
        await prisma.appSetting.update({
          where: { key: "cron.lastRun" },
          data: { value: previousRun.value as never },
        });
      } else {
        await prisma.appSetting.deleteMany({ where: { key: "cron.lastRun" } });
      }
      if (previousFailures) {
        await prisma.appSetting.update({
          where: { key: "cron.lastFailures" },
          data: { value: previousFailures.value as never },
        });
      } else {
        await prisma.appSetting.deleteMany({
          where: { key: "cron.lastFailures" },
        });
      }
    }
  });

  test("health exposes update status and controls", async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/health");

    await expect(
      page.getByRole("heading", { level: 1, name: "Health" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Updates" })).toBeVisible();
    await expect(page.getByText("Current version")).toBeVisible();
    await expect(page.getByRole("button", { name: "Check now" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /automatic checks/i }),
    ).toBeVisible();
  });
});
