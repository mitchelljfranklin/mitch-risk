import { expect, test } from "@playwright/test";

import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from "./global-setup";
import { waitForAppHydrated } from "./helpers";
import { prisma } from "@/lib/prisma";

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function signInAsAdmin(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_ADMIN_EMAIL);
  await page.getByLabel("Password").fill(E2E_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
}

test("profile save shows its success toast in production", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/profile");

  // Verifying the current password with no other change still returns a success
  // state — the toast must fire even though updateProfileAction no longer
  // revalidates its own /profile route.
  await page.getByLabel("Current password").fill(E2E_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Profile updated.")).toBeVisible({
    timeout: 30000,
  });
});

test("profile name update refreshes the header and form", async ({ page }) => {
  await signInAsAdmin(page);
  const admin = await prisma.user.findUniqueOrThrow({
    where: { email: E2E_ADMIN_EMAIL },
    select: { name: true },
  });
  const updatedName = `${admin.name} Updated`;
  try {
    await page.goto("/profile");
    await page.getByLabel("Name").fill(updatedName);
    await page.getByLabel("Current password").fill(E2E_ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Profile updated.")).toBeVisible({
      timeout: 30000,
    });
    await expect(page.locator("header").getByText(updatedName)).toBeVisible();
    await expect(page.getByLabel("Name")).toHaveValue(updatedName);
  } finally {
    await prisma.user.update({
      where: { email: E2E_ADMIN_EMAIL },
      data: { name: admin.name },
    });
  }
});

test("vendor edit shows its success toast in production", async ({ page }) => {
  await signInAsAdmin(page);
  const vendor = await prisma.vendor.findFirstOrThrow({
    where: { name: "E2E Vendor" },
    select: { id: true },
  });
  await page.goto(`/vendors/${vendor.id}/edit`);

  await page.getByLabel("Vendor name").fill("E2E Vendor");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Vendor updated.")).toBeVisible({
    timeout: 30000,
  });
});

test("vendor edit tracks unsaved content and select changes and resets them", async ({
  page,
}) => {
  await signInAsAdmin(page);
  const vendor = await prisma.vendor.findFirstOrThrow({
    where: { name: "E2E Vendor" },
    select: { id: true, name: true, tier: true },
  });
  await page.goto(`/vendors/${vendor.id}/edit`);

  const nameInput = page.getByLabel("Vendor name");
  const resetButton = page.getByRole("button", { name: "Reset changes" });
  await expect(page.getByText("All changes saved.")).toBeVisible();
  await expect(resetButton).toBeDisabled();

  await nameInput.fill("Draft vendor name");
  await expect(page.getByText("You have unsaved changes.")).toBeVisible();
  await expect(resetButton).toBeEnabled();
  await resetButton.click();
  await expect(nameInput).toHaveValue(vendor.name);
  await expect(page.getByText("All changes saved.")).toBeVisible();
  await expect(resetButton).toBeDisabled();

  const targetTierLabel = vendor.tier === "LOW" ? "High" : "Low";
  const tierSelect = page.getByRole("combobox", { name: "Tier" });
  const initialTierText = (await tierSelect.textContent())?.trim() ?? "";
  await tierSelect.click();
  await page.getByRole("option", { name: targetTierLabel }).click();
  await expect(page.getByText("You have unsaved changes.")).toBeVisible();
  await resetButton.click();
  await expect(page.getByText("All changes saved.")).toBeVisible();
  await expect(tierSelect).toContainText(initialTierText);
  await expect(resetButton).toBeDisabled();
});

test("vendor edit adopts server-normalized values after a save", async ({
  page,
}) => {
  await signInAsAdmin(page);
  const vendor = await prisma.vendor.findFirstOrThrow({
    where: { name: "E2E Vendor" },
    select: { id: true, name: true },
  });
  await page.goto(`/vendors/${vendor.id}/edit`);
  await waitForAppHydrated(page);

  const nameInput = page.getByLabel("Vendor name");
  await nameInput.fill(`  ${vendor.name}  `);
  await expect(page.getByText("You have unsaved changes.")).toBeVisible();

  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Vendor updated.")).toBeVisible({
    timeout: 30000,
  });
  await expect(nameInput).toHaveValue(vendor.name);
  await expect(page.getByText("All changes saved.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Reset changes" }),
  ).toBeDisabled();
});

test("vendor edit save bar stays pinned while scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await signInAsAdmin(page);
  const vendor = await prisma.vendor.findFirstOrThrow({
    where: { name: "E2E Vendor" },
    select: { id: true },
  });
  await page.goto(`/vendors/${vendor.id}/edit`);
  await waitForAppHydrated(page);

  const saveBar = page.getByRole("status").locator("..");
  await expect(saveBar).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  const topBox = await saveBar.boundingBox();
  await page.evaluate(() => window.scrollTo(0, 160));
  const scrolledBox = await saveBar.boundingBox();

  expect(topBox).not.toBeNull();
  expect(scrolledBox).not.toBeNull();
  if (!topBox || !scrolledBox) return;
  expect(topBox.y + topBox.height).toBeLessThanOrEqual(480);
  expect(scrolledBox.y + scrolledBox.height).toBeLessThanOrEqual(480);
  expect(Math.abs(scrolledBox.y - topBox.y)).toBeLessThanOrEqual(2);
});
