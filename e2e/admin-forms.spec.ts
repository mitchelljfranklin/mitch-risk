import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";
import { signInAsAdmin, waitForAppHydrated } from "./helpers";

test.describe("admin form patterns", () => {
  test("scoring shows a live preview and inline field validation", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/scoring");

    const amberInput = page.getByLabel("Amber ≥");
    const greenInput = page.getByLabel("Green ≥");
    const originalAmber = await amberInput.inputValue();
    const originalGreen = await greenInput.inputValue();

    await expect(page.getByText("Live preview")).toBeVisible();
    await greenInput.fill("0.8");
    await amberInput.fill("0.9");

    const error = page.getByText(
      "Amber threshold must be lower than the green threshold.",
    );
    await expect(error.first()).toBeVisible();
    await expect(amberInput).toHaveAttribute("aria-invalid", "true");
    const describedBy = await amberInput.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(page.getByRole("img", { name: /RAG/ })).toHaveCount(0);

    await amberInput.fill("0.6");
    await expect(error.first()).toBeHidden();
    await expect(amberInput).not.toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("img", { name: /RAG bands/ })).toBeVisible();
    await expect(page.getByText("Amber 60–80%").first()).toBeVisible();

    await amberInput.fill(originalAmber);
    await greenInput.fill(originalGreen);
  });

  test("storage shows only fields for the selected provider", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/storage");
    await waitForAppHydrated(page);

    await expect(page.getByRole("combobox", { name: "Provider" })).toHaveCount(
      0,
    );
    await expect(page.getByText("Storage provider")).toBeVisible();

    const local = page.getByRole("radio", { name: "Local disk", exact: true });
    const s3 = page.getByRole("radio", { name: "Amazon S3", exact: true });
    const azure = page.getByRole("radio", { name: "Azure Blob", exact: true });
    await expect(local).toBeVisible();
    await expect(s3).toBeVisible();
    await expect(azure).toBeVisible();

    await s3.check();
    await expect(page.getByLabel("Bucket", { exact: true })).toBeVisible();
    await expect(
      page.getByLabel("Container name", { exact: true }),
    ).toBeHidden();

    await azure.check();
    await expect(
      page.getByLabel("Container name", { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Bucket", { exact: true })).toBeHidden();

    await local.check();
    await expect(local).toBeChecked();
    await expect(page.getByLabel("Bucket", { exact: true })).toBeHidden();
    await expect(
      page.getByLabel("Container name", { exact: true }),
    ).toBeHidden();
  });

  test("SSO credential fields appear only while a provider is enabled", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/sign-in");

    const enabledCheckboxes = page.getByRole("checkbox", { name: "Enabled" });
    await expect(enabledCheckboxes).toHaveCount(3);
    const entraSection = page.getByRole("region", {
      name: "Microsoft Entra ID",
    });
    const entra = enabledCheckboxes.nth(0);
    const initiallyEnabled = await entra.isChecked();
    if (initiallyEnabled) {
      await entra.click();
    }
    await expect(
      entraSection.getByText("Disabled", { exact: true }),
    ).toBeVisible();
    const entraClientId = page.getByLabel("Client ID").first();
    await expect(entraClientId).toBeHidden();

    await entra.click();
    await expect(entraClientId).toBeVisible();
    await expect(
      entraSection.getByText("Enabled", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      entraSection.getByText(/^(Configured|Not set)$/).first(),
    ).toBeVisible();
    await entraClientId.fill("draft-entra-client");
    await entra.click();
    await expect(entraClientId).toBeHidden();
    await entra.click();
    await expect(entraClientId).toHaveValue("draft-entra-client");
    await entra.click();
    if (initiallyEnabled) {
      await entra.click();
    }
  });

  test("API key validation errors appear inline and copy is current", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/api");

    await expect(
      page.getByText(/Keys have full access to every endpoint/),
    ).toHaveCount(0);
    await expect(
      page.getByText(/limited to permissions you hold/).first(),
    ).toBeVisible();

    await page.getByLabel("Name").fill(`E2E invalid key ${Date.now()}`);
    const fullAccess = page.getByRole("checkbox", { name: "Full access" });
    if (await fullAccess.isChecked()) {
      await fullAccess.click();
    }
    await page.getByRole("button", { name: "Create key" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Invalid input." }),
    ).toBeVisible({ timeout: 15000 });
  });

  test("API key creation rejects malformed IP allowlists inline", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/api");
    const keyName = `E2E invalid ip key ${Date.now()}`;
    await page.getByLabel("Name").fill(keyName);
    await page.getByLabel("Allowed IPs (optional)").fill("not-an-ip");
    await page.getByRole("button", { name: "Create key" }).click();

    await expect(page.getByLabel("Allowed IPs (optional)")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(
      page.getByRole("alert").filter({ hasText: "Invalid input." }).first(),
    ).toBeVisible({ timeout: 15000 });
    expect(await prisma.apiKey.count({ where: { name: keyName } })).toBe(0);
  });

  test("API key creation still reveals the one-time key", async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/api");

    const keyName = `E2E key ${Date.now()}`;
    try {
      await page.getByLabel("Name").fill(keyName);
      await page.getByRole("button", { name: "Create key" }).click();
      await expect(page.getByText("Key created — copy it now")).toBeVisible({
        timeout: 15000,
      });
      const keyInput = page.locator("input[readonly]");
      await expect(keyInput).toHaveValue(/^mrk_/);
      await page.getByRole("button", { name: "Done" }).click();
      await expect(page.getByText("Key created — copy it now")).toHaveCount(0);
      await expect(page.getByText(keyName)).toBeVisible();
    } finally {
      await prisma.apiKey.deleteMany({ where: { name: keyName } });
    }
  });

  test("health shows status cards and scheduler details", async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/health");

    await expect(
      page.getByRole("heading", { level: 1, name: "Health" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Open scheduling" }),
    ).toHaveAttribute("href", "/admin/scheduling");
    await expect(page.getByText("Application", { exact: true })).toBeVisible();
    await expect(page.getByText("Database", { exact: true })).toBeVisible();
    await expect(page.getByText("Scheduler", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Updates", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Scheduled jobs" }),
    ).toBeVisible();
    await expect(page.getByText("Built-in scheduler")).toBeVisible();
    await expect(page.getByText("Last scheduled run")).toBeVisible();
    await expect(
      page.getByText("Scheduled portfolio board pack"),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Configure" })).toHaveAttribute(
      "href",
      "/admin/scheduling",
    );
  });

  test("scheduling splits cadence from the portfolio board pack", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/scheduling");

    await expect(
      page.getByRole("heading", { name: "Assessment cadence" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Portfolio board pack" }),
    ).toBeVisible();
    await expect(
      page.getByText(/Emails the full portfolio risk PDF/),
    ).toBeVisible();
    await expect(
      page.getByLabel("Reminder offsets (days before due)"),
    ).toBeVisible();
    await expect(page.getByLabel("Built-in scheduler")).toBeVisible();
    await expect(page.getByText("Pending", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Save changes" }),
    ).toBeVisible();
  });
});
