import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";

import { signInAsAdmin } from "./helpers";

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("vendor detail shows the hybrid overview, risk profile, and responsibilities tab", async ({
  page,
}) => {
  const vendor = await prisma.vendor.findFirstOrThrow({
    where: { name: "E2E Vendor" },
    select: { id: true, name: true },
  });

  await signInAsAdmin(page);
  await page.goto(`/vendors/${vendor.id}`);

  await expect(page.getByRole("heading", { name: vendor.name })).toBeVisible();
  await expect(page.getByText("Overall score", { exact: true })).toBeVisible();
  await expect(page.getByText("Last assessed", { exact: true })).toBeVisible();
  await expect(page.getByText("Risk profile", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Assessment history" }),
  ).toBeVisible();
  await expect(page.getByText("Vendor profile", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Framework coverage", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Activity", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Certifications & attestations", { exact: true }),
  ).toBeVisible();

  await page.getByRole("tab", { name: /Responsibilities/ }).click();
  await expect(page).toHaveURL(/tab=responsibilities/);
  await expect(
    page.getByRole("tab", { name: /Responsibilities/ }),
  ).toHaveAttribute("aria-selected", "true");

  await page.getByRole("tab", { name: "Overview" }).click();
  const moreActions = page.getByRole("button", { name: "More actions" });
  await expect(moreActions).toBeVisible();
  await moreActions.click();
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeVisible();
  await page.keyboard.press("Escape");
});
