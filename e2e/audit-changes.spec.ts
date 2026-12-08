import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";

import { signInAsAdmin } from "./helpers";

const VENDOR_NAME = "Audit UI Vendor";
const UPDATED_VENDOR_NAME = "Audit UI Vendor Updated";

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("audit log shows localized field labels and before/after values", async ({
  page,
}) => {
  const vendor = await prisma.vendor.create({
    data: {
      name: VENDOR_NAME,
      contactEmail: "audit-ui@example.test",
    },
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/vendors/${vendor.id}/edit`);
    await page.getByLabel("Vendor name").fill(UPDATED_VENDOR_NAME);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Vendor updated.")).toBeVisible({
      timeout: 30000,
    });

    await page.goto("/admin/audit");
    await expect(page.getByText(/IP address:/).first()).toBeVisible();
    await expect(page.getByText(/Browser:/).first()).toBeVisible();
    const englishRow = page
      .getByRole("row")
      .filter({ hasText: "Updated vendor" })
      .first();
    await expect(englishRow).toContainText("Name");
    await expect(englishRow).toContainText(VENDOR_NAME);
    await expect(englishRow).toContainText(UPDATED_VENDOR_NAME);
    await expect(englishRow).toContainText("→");

    await page
      .context()
      .addCookies([
        { name: "NEXT_LOCALE", value: "es", url: "http://localhost:3000" },
      ]);
    await page.reload();

    const spanishRow = page
      .getByRole("row")
      .filter({ hasText: "Proveedor actualizado" })
      .first();
    await expect(spanishRow).toContainText("Nombre");
    await expect(spanishRow).toContainText(VENDOR_NAME);
    await expect(spanishRow).toContainText(UPDATED_VENDOR_NAME);
    await expect(spanishRow).toContainText("→");
  } finally {
    await prisma.auditLog.deleteMany({
      where: { entityType: "Vendor", entityId: vendor.id },
    });
    await prisma.vendor.delete({ where: { id: vendor.id } }).catch(() => {});
  }
});
