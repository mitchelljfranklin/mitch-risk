import { expect, test } from "@playwright/test";

import { getEmailSettings, updateEmailSettings } from "@/lib/settings";
import { signInAsAdmin, waitForAppHydrated } from "./helpers";

type EditableEmailSettings = Parameters<typeof updateEmailSettings>[0];

const TEST_SMTP_HOST = "smtp.example.test";

async function snapshotEmailSettings(): Promise<EditableEmailSettings> {
  const current = await getEmailSettings();
  return {
    smtpHost: current.smtpHost,
    smtpPort: current.smtpPort,
    smtpUser: current.smtpUser,
    fromAddress: current.fromAddress,
    fromName: current.fromName,
    smtpPassword: "",
  };
}

test.describe("admin email", () => {
  test("shows configured status, loopback warning, test controls and links to templates and tracking", async ({
    page,
  }) => {
    const original = await snapshotEmailSettings();
    try {
      await updateEmailSettings({ ...original, smtpHost: TEST_SMTP_HOST });
      await signInAsAdmin(page);
      await page.goto("/admin/email");
      await waitForAppHydrated(page);
      const appOrigin = new URL(page.url()).origin;

      await expect(
        page.getByRole("heading", { name: "Email", level: 1 }),
      ).toBeVisible();
      await expect(page.getByText("SMTP", { exact: true })).toBeVisible();
      await expect(
        page.getByText("SMTP configured", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("SMTP is not configured yet")).toHaveCount(0);
      await expect(
        page.getByText("APP_URL points at a loopback address"),
      ).toBeVisible();
      await expect(
        page.getByText(`APP_URL is set to ${appOrigin}`),
      ).toBeVisible();

      await expect(
        page.getByRole("heading", { name: "Test delivery" }),
      ).toBeVisible();
      await expect(page.getByLabel("Send test email to")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Send test" }),
      ).toBeVisible();

      await expect(
        page.getByRole("heading", { name: "What uses email" }),
      ).toBeVisible();
      const main = page.locator("#main-content");
      const templateLinks = main.getByRole("link", { name: "Email templates" });
      const trackingLinks = main.getByRole("link", { name: "Email tracking" });
      await expect(templateLinks).toHaveCount(2);
      await expect(trackingLinks).toHaveCount(2);
      await expect(templateLinks.first()).toHaveAttribute(
        "href",
        "/admin/templates",
      );
      await expect(trackingLinks.first()).toHaveAttribute(
        "href",
        "/admin/email-tracking",
      );

      await expect(
        page.getByRole("navigation", { name: "Email templates" }),
      ).toHaveCount(0);
      await expect(page.getByText("Live sample preview")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Save changes" }),
      ).toHaveCount(0);

      await templateLinks.first().click();
      await expect(page).toHaveURL(/\/admin\/templates$/);
    } finally {
      await updateEmailSettings(original);
    }
  });

  test("shows the missing-host warning and not-configured badge when no SMTP host is saved", async ({
    page,
  }) => {
    const original = await snapshotEmailSettings();
    try {
      await updateEmailSettings({ ...original, smtpHost: "" });
      await signInAsAdmin(page);
      await page.goto("/admin/email");
      await waitForAppHydrated(page);

      await expect(
        page.getByText("Not configured", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("SMTP is not configured yet")).toBeVisible();
      await expect(
        page.getByText(
          "Outbound email is disabled until an SMTP host is saved.",
        ),
      ).toBeVisible();
      await expect(
        page.getByText("APP_URL points at a loopback address"),
      ).toHaveCount(0);
    } finally {
      await updateEmailSettings(original);
    }
  });
});
