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
      const primarySample = preview.getByText("Primary button", {
        exact: true,
      });
      await expect(primarySample).toBeVisible();
      await expect(
        preview.getByText("Secondary button", { exact: true }),
      ).toBeVisible();

      const resetButton = page.getByRole("button", { name: "Reset changes" });
      await expect(resetButton).toBeDisabled();

      const radius = page.getByLabel("Border radius (px)");
      const savedRadius = await radius.inputValue();
      const nextRadius = savedRadius === "14" ? "13" : "14";
      await radius.fill(nextRadius);

      await expect(primarySample).toHaveCSS("border-radius", `${nextRadius}px`);
      await expect(page.getByText("You have unsaved changes.")).toBeVisible();
      await expect(resetButton).toBeEnabled();

      await resetButton.click();
      await expect(radius).toHaveValue(savedRadius);
      await expect(primarySample).toHaveCSS(
        "border-radius",
        `${savedRadius}px`,
      );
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

  test("appearance shows contrast checks, width rules and a dark brand preview", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/appearance");
    await waitForAppHydrated(page);

    await expect(page.getByRole("heading", { name: "Branding" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Contrast check" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Layout" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Page width rules" }),
    ).toBeVisible();
    await expect(page.getByText("Pass").first()).toBeVisible();
    await expect(page.getByRole("group", { name: "Page width" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Open live style guide" }),
    ).toBeVisible();

    const preview = page
      .locator("section")
      .filter({ hasText: "Live brand preview" });
    await expect(preview.locator(".dark")).toHaveCount(0);
    await preview.getByRole("button", { name: "Dark" }).click();
    await expect(preview.getByRole("button", { name: "Dark" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(preview.locator(".dark")).toHaveCount(1);
  });

  test("reset to defaults restores defaults and shows the last update", async ({
    page,
  }) => {
    const original = await getAppearanceSettings();
    try {
      await updateAppearanceSettings({
        primaryHex: "#123456",
        secondaryHex: "#654321",
        logoKey: "",
        borderRadius: 14,
        pageWidth: "wide",
      });
      await signInAsAdmin(page);
      await page.goto("/admin/appearance");
      await waitForAppHydrated(page);

      const primaryInput = page.getByRole("textbox", {
        name: "Primary colour",
        exact: true,
      });
      await expect(primaryInput).toHaveValue("#123456");

      await page.getByRole("button", { name: "Reset to defaults" }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Reset to defaults" }).click();

      await expect(page.getByText("Appearance reset to defaults.")).toBeVisible(
        {
          timeout: 30000,
        },
      );
      await expect(primaryInput).toHaveValue("");
      await expect(
        page.getByRole("textbox", { name: "Secondary colour", exact: true }),
      ).toHaveValue("");
      await expect(page.getByLabel("Border radius (px)")).toHaveValue(
        String(DEFAULT_BORDER_RADIUS),
      );
      await expect(
        page.getByRole("radio", { name: "Constrained", exact: true }),
      ).toBeChecked();
      await expect(page.getByText("Last updated")).toBeVisible();
      await expect(page.getByText("All changes saved.")).toBeVisible();
    } finally {
      await updateAppearanceSettings(original);
    }
  });
});
