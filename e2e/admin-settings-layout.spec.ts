import { expect, test } from "@playwright/test";

import { DEFAULT_BORDER_RADIUS } from "@/lib/appearance-defaults";
import {
  getAppearanceSettings,
  getOrganizationSettings,
  updateAppearanceSettings,
  updateOrganizationSettings,
} from "@/lib/settings";
import { signInAsAdmin, waitForAppHydrated } from "./helpers";

test.describe("admin settings layout", () => {
  test("general shows a live workspace preview, quick links and unsaved-change controls", async ({
    page,
  }) => {
    const organization = await getOrganizationSettings();
    await signInAsAdmin(page);
    await page.goto("/admin/general");
    await waitForAppHydrated(page);

    const preview = page
      .locator("section")
      .filter({ hasText: "Workspace preview" });
    await expect(preview).toBeVisible();
    await expect(preview.getByText(organization.name)).toBeVisible();
    await expect(preview.getByText("Default language")).toBeVisible();

    const rail = page.locator("aside");
    await expect(rail.getByRole("link", { name: /Appearance/ })).toBeVisible();
    await expect(rail.getByRole("link", { name: /Email/ })).toBeVisible();
    await expect(
      rail.getByRole("link", { name: /Trust Center/ }),
    ).toBeVisible();

    const resetButton = page.getByRole("button", { name: "Reset changes" });
    await expect(resetButton).toBeDisabled();
    await expect(page.getByText("All changes saved.")).toBeVisible();

    const nameInput = page.getByLabel("Organization name");
    const savedName = await nameInput.inputValue();
    await nameInput.fill("Preview Widgets Ltd");

    await expect(preview.getByText("Preview Widgets Ltd")).toBeVisible();
    await expect(page.getByText("You have unsaved changes.")).toBeVisible();
    await expect(resetButton).toBeEnabled();

    await resetButton.click();
    await expect(nameInput).toHaveValue(savedName);
    await expect(preview.getByText(savedName)).toBeVisible();
    await expect(page.getByText("All changes saved.")).toBeVisible();
    await expect(resetButton).toBeDisabled();
  });

  test("appearance shows a live brand preview and clearable unsaved changes", async ({
    page,
  }) => {
    const original = await getAppearanceSettings();
    try {
      await signInAsAdmin(page);
      await page.goto("/admin/appearance");
      await waitForAppHydrated(page);

      const preview = page
        .locator("section")
        .filter({ hasText: "Live brand preview" });
      await expect(preview).toBeVisible();
      await expect(preview.getByText("Primary button")).toBeVisible();
      await expect(preview.getByText("Secondary button")).toBeVisible();

      const resetButton = page.getByRole("button", { name: "Reset changes" });
      await expect(resetButton).toBeDisabled();

      const radius = page.getByLabel("Border radius (px)");
      const savedRadius = await radius.inputValue();
      const nextRadius = savedRadius === "14" ? "13" : "14";
      await radius.fill(nextRadius);

      await expect(
        preview.getByText(nextRadius, { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("You have unsaved changes.")).toBeVisible();
      await expect(resetButton).toBeEnabled();

      await resetButton.click();
      await expect(radius).toHaveValue(savedRadius);
      await expect(page.getByText("All changes saved.")).toBeVisible();
      await expect(resetButton).toBeDisabled();

      const saveRadius = savedRadius === "11" ? "12" : "11";
      await radius.fill(saveRadius);
      await page.getByRole("button", { name: "Save appearance" }).click();
      await expect(page.getByText("Appearance settings saved.")).toBeVisible({
        timeout: 30000,
      });
      await expect(page.getByText("All changes saved.")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Reset changes" }),
      ).toBeDisabled();
    } finally {
      await updateAppearanceSettings(original);
    }
  });

  test("a server-normalized organization name clears unsaved changes", async ({
    page,
  }) => {
    const original = await getOrganizationSettings();
    try {
      await signInAsAdmin(page);
      await page.goto("/admin/general");
      await waitForAppHydrated(page);

      const nameInput = page.getByLabel("Organization name");
      await nameInput.fill(`  ${original.name}  `);
      await expect(page.getByText("You have unsaved changes.")).toBeVisible();

      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Organization settings saved.")).toBeVisible({
        timeout: 30000,
      });
      await expect(nameInput).toHaveValue(original.name);
      await expect(page.getByText("All changes saved.")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Reset changes" }),
      ).toBeDisabled();
    } finally {
      await updateOrganizationSettings(original);
    }
  });

  test("a cleared border radius saves the default and clears unsaved changes", async ({
    page,
  }) => {
    const original = await getAppearanceSettings();
    try {
      await signInAsAdmin(page);
      await page.goto("/admin/appearance");
      await waitForAppHydrated(page);

      const radius = page.getByLabel("Border radius (px)");
      await radius.fill("");
      await expect(page.getByText("You have unsaved changes.")).toBeVisible();

      await page.getByRole("button", { name: "Save appearance" }).click();
      await expect(page.getByText("Appearance settings saved.")).toBeVisible({
        timeout: 30000,
      });
      await expect(radius).toHaveValue(String(DEFAULT_BORDER_RADIUS));
      await expect(page.getByText("All changes saved.")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Reset changes" }),
      ).toBeDisabled();
    } finally {
      await updateAppearanceSettings(original);
    }
  });
});
