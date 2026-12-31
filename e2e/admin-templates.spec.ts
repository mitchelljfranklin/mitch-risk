import { expect, test } from "@playwright/test";

import {
  getEmailTemplateSettings,
  getOrganizationSettings,
  updateEmailTemplateFields,
} from "@/lib/settings";
import { getEmailTemplateDefaults } from "@/lib/settings/email-templates";
import { signInAsAdmin, waitForAppHydrated } from "./helpers";

test.describe("admin email templates", () => {
  test("lists templates by group, inserts tokens, updates preview and guards unsaved switches", async ({
    page,
  }) => {
    const organization = await getOrganizationSettings();
    await signInAsAdmin(page);
    await page.goto("/admin/templates");
    await waitForAppHydrated(page);

    await expect(
      page.getByRole("heading", { name: "Email templates", level: 1 }),
    ).toBeVisible();
    const picker = page.getByRole("navigation", { name: "Email templates" });
    await expect(
      picker.getByText("Assessments", { exact: true }),
    ).toBeVisible();
    await expect(
      picker.getByText("Notifications", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Invite email" }),
    ).toBeVisible();

    const preview = page
      .locator("section")
      .filter({ hasText: "Live sample preview" });
    await expect(preview).toBeVisible();
    await expect(
      preview.getByText("Annual security review").first(),
    ).toBeVisible();
    await expect(preview.getByText("Acme Logistics").first()).toBeVisible();

    const body = page.getByLabel("Body", { exact: true });
    await body.click();
    await page
      .locator("#template-body")
      .evaluate((element: HTMLTextAreaElement) => {
        element.setSelectionRange(element.value.length, element.value.length);
      });
    await page.getByRole("button", { name: "{{appName}}" }).click();
    await expect(body).toHaveValue(/\{\{appName\}\}$/);
    await expect(preview.getByText(organization.name).first()).toBeVisible();

    const subject = page.getByLabel("Subject", { exact: true });
    await subject.fill("Custom subject {{assessmentTitle}}");
    await expect(
      preview.getByText("Custom subject Annual security review"),
    ).toBeVisible();

    await picker
      .getByRole("button", { name: "Reminder email", exact: true })
      .click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.getByRole("button", { name: "Discard changes" }).click();
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Reminder email",
        exact: true,
      }),
    ).toBeVisible();
  });

  test("deep-links a template and shows sample delivery controls", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/templates?template=reset");
    await waitForAppHydrated(page);

    await expect(
      page.getByRole("heading", { level: 2, name: "Password reset email" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Send a sample email" }),
    ).toBeVisible();
    await expect(page.getByLabel("Recipient")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Send sample" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Preview" })).toBeVisible();
  });

  test("saves a template and resets it to the built-in default", async ({
    page,
  }) => {
    const original = await getEmailTemplateSettings();
    const defaults = getEmailTemplateDefaults();
    try {
      await signInAsAdmin(page);
      await page.goto("/admin/templates");
      await waitForAppHydrated(page);

      const customSubject = "E2E custom subject {{assessmentTitle}}";
      const customBody = "E2E custom body {{vendorName}}";
      await page.getByLabel("Subject", { exact: true }).fill(customSubject);
      await page.getByLabel("Body", { exact: true }).fill(customBody);
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Invite email saved.")).toBeVisible({
        timeout: 15000,
      });

      await page.reload();
      await waitForAppHydrated(page);
      await expect(page.getByLabel("Subject", { exact: true })).toHaveValue(
        customSubject,
      );
      await expect(page.getByLabel("Body", { exact: true })).toHaveValue(
        customBody,
      );

      await page.getByRole("button", { name: "Reset to default" }).click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await page.getByRole("button", { name: "Reset", exact: true }).click();
      await expect(
        page.getByText("Invite email reset to default."),
      ).toBeVisible({ timeout: 15000 });

      await page.reload();
      await waitForAppHydrated(page);
      await expect(page.getByLabel("Subject", { exact: true })).toHaveValue(
        defaults.inviteSubject,
      );
      await expect(page.getByLabel("Body", { exact: true })).toHaveValue(
        defaults.inviteBody,
      );
    } finally {
      await updateEmailTemplateFields(original);
    }
  });
});
