import { expect, test } from "@playwright/test";

import { signInAsAdmin, signInAsViewer, waitForAppHydrated } from "./helpers";

test.describe("header create menu", () => {
  test("admin can start a new vendor, assessment, self-assessment or template", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await waitForAppHydrated(page);

    await page
      .locator("header")
      .getByRole("button", { name: "Create", exact: true })
      .click();
    for (const label of [
      "New vendor",
      "New assessment",
      "New self-assessment",
      "New template",
    ]) {
      await expect(
        page.getByRole("menuitem", { name: label, exact: true }),
      ).toBeVisible();
    }

    await page
      .getByRole("menuitem", { name: "New vendor", exact: true })
      .click();
    await page.waitForURL("**/vendors/new");
    await expect(
      page.getByRole("heading", { name: "New vendor", level: 1 }),
    ).toBeVisible();
  });

  test("viewer does not see the create menu", async ({ page }) => {
    await signInAsViewer(page);
    await expect(
      page
        .locator("header")
        .getByRole("button", { name: "Create", exact: true }),
    ).toHaveCount(0);
  });
});

test.describe("shell keyboard and mobile sidebar", () => {
  test("Ctrl+B toggles the sidebar except while typing", async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto("/admin");
    await waitForAppHydrated(page);

    const sidebar = page.locator('[data-slot="sidebar"][data-state]');
    await expect(sidebar).toHaveAttribute("data-state", "expanded");

    await page.keyboard.press("Control+b");
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    await page.keyboard.press("Control+b");
    await expect(sidebar).toHaveAttribute("data-state", "expanded");

    await page.getByLabel("Find a setting").focus();
    await page.keyboard.press("Control+b");
    await expect(sidebar).toHaveAttribute("data-state", "expanded");
  });

  test("? does not open the command palette while typing", async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto("/admin");
    await waitForAppHydrated(page);

    await page.getByLabel("Find a setting").focus();
    await page.keyboard.press("?");
    await expect(page.getByPlaceholder("Search pages...")).toHaveCount(0);

    await page.getByRole("heading", { name: "Admin", level: 1 }).click();
    await page.keyboard.press("?");
    await expect(page.getByPlaceholder("Search pages...")).toBeVisible();
  });

  test("mobile sidebar closes on navigation and returns focus on Escape", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 500, height: 800 });
    await signInAsAdmin(page);
    await page.goto("/admin");
    await waitForAppHydrated(page);

    const trigger = page.getByRole("button", { name: "Toggle sidebar" });
    const sheet = page.locator('[data-mobile="true"]');

    await trigger.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole("link", { name: "General", exact: true }).click();
    await page.waitForURL("**/admin/general");
    await expect(sheet).toHaveCount(0);
  });
});
