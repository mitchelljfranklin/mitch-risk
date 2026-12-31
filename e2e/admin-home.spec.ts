import { expect, test } from "@playwright/test";

import { signInAsAdmin, waitForAppHydrated } from "./helpers";

test.describe("admin home", () => {
  test("shows a searchable directory, checklist, health and recent activity", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin");

    await expect(
      page.getByRole("heading", { name: "Admin", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Settings directory" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Setup checklist" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Health summary" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Recent admin activity" }),
    ).toBeVisible();
    await expect(page.locator("#main-content")).not.toHaveClass(/max-w-/);

    await waitForAppHydrated(page);
    const directory = page
      .locator("section")
      .filter({ hasText: "Settings directory" });
    const search = page.getByLabel("Find a setting");
    await search.fill("smtp");

    await expect(directory.locator('a[href="/admin/email"]')).toBeVisible();
    await expect(directory.locator('a[href="/admin/users"]')).toHaveCount(0);

    await search.fill("no-such-admin-section");
    await expect(
      directory.getByText("No admin sections match your search."),
    ).toBeVisible();
    await directory.getByRole("button", { name: "Clear search" }).click();
    await expect(directory.locator('a[href="/admin/users"]')).toBeVisible();
    await expect(directory.locator('a[href="/admin/templates"]')).toBeVisible();
    await expect(directory.locator('a[href="/admin/templates"]')).toContainText(
      /Built-in defaults|template customised|templates customised/,
    );
    await expect(directory.locator('a[href="/admin/sign-in"]')).toContainText(
      /Password sign-in only|SSO provider/,
    );
    await expect(
      directory.locator('a[href="/admin/rate-limits"]'),
    ).toContainText(/Portal \d+\/min · login \d+\/min/);
    await expect(
      directory.locator('a[href="/admin/email-tracking"]'),
    ).toContainText(/Retention: \d+ days?|Retention: indefinite/);
    await expect(directory.locator('a[href="/admin/audit"]')).toContainText(
      /Retention: \d+ days?|Retention: indefinite/,
    );
  });

  test("directory links and checklist items open their admin sections", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin");

    const directory = page
      .locator("section")
      .filter({ hasText: "Settings directory" });
    await directory.locator('a[href="/admin/general"]').click();
    await page.waitForURL("**/admin/general");
    await expect(
      page.getByRole("heading", { name: "General", level: 1 }),
    ).toBeVisible();
    await expect(page.locator("#main-content")).not.toHaveClass(/max-w-/);

    await page.goto("/admin");
    const checklist = page
      .locator("section")
      .filter({ hasText: "Setup checklist" });
    await checklist.getByRole("link", { name: /Organization details/ }).click();
    await page.waitForURL("**/admin/general");
  });
});
