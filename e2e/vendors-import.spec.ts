import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";

import { signInAsAdmin } from "./helpers";

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("partial vendor import reports row errors and blocks duplicate resubmission", async ({
  page,
}) => {
  const validName = `E2E Import ${Date.now()}`;

  try {
    await signInAsAdmin(page);
    await page.goto("/vendors/import");

    const csv = `name,contactemail\n${validName},import@example.test\nBad Row,not-an-email\n`;
    await page.locator("#file").setInputFiles({
      name: "vendors.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await expect(page.getByText("2 vendors found")).toBeVisible();
    await page.getByRole("button", { name: /Next/ }).click();
    await page.getByRole("button", { name: "Import vendors" }).click();

    await expect(
      page.getByRole("button", { name: "Import another file" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Import vendors" }),
    ).toHaveCount(0);
    const reviewRegion = page.getByRole("region", { name: "Step 2: Review" });
    await expect(reviewRegion.getByRole("status")).toContainText("1 created");
    await expect(reviewRegion.getByRole("alert")).toContainText("Row 3");
    expect(await prisma.vendor.count({ where: { name: validName } })).toBe(1);

    await page.getByRole("button", { name: "Import another file" }).click();
    await expect(page.getByLabel("CSV file")).toBeVisible();
    expect(await prisma.vendor.count({ where: { name: validName } })).toBe(1);
  } finally {
    await prisma.vendor.deleteMany({ where: { name: validName } });
  }
});
