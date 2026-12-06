import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import { signInAsAdmin } from "./helpers";

const VENDOR_PREFIX = "E2E Responsibility Attachment";

test.afterAll(async () => {
  const vendors = await prisma.vendor.findMany({
    where: { name: { startsWith: VENDOR_PREFIX } },
    select: { id: true },
  });
  for (const vendor of vendors) {
    await deleteVendor(vendor.id);
  }
  await prisma.$disconnect();
});

test("removing a responsibility attachment does not submit the update form", async ({
  page,
}) => {
  const vendor = await createVendor({
    name: `${VENDOR_PREFIX} ${Date.now()}`,
    contactName: "",
    contactEmail: "responsibility@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const action = await prisma.customerResponsibilityAction.create({
    data: {
      vendorId: vendor.id,
      controlCode: "E2E-1",
      frameworkName: "E2E Framework",
      controlTitle: "E2E responsibility control",
      status: "PENDING",
    },
  });
  const storageKey = toManagedStorageKey(
    `e2e/responsibility-${Date.now()}.pdf`,
  );
  const contents = Buffer.from("%PDF-1.4\n");
  await storage.save(storageKey, contents);
  await prisma.attachment.create({
    data: {
      entityType: "CustomerResponsibilityAction",
      entityId: action.id,
      fileName: "responsibility-evidence.pdf",
      storageKey,
      mimeType: "application/pdf",
      sizeBytes: contents.length,
    },
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/vendors/${vendor.id}`);
    await expect(page.getByText("E2E responsibility control")).toBeVisible();

    await page.getByRole("button", { name: "Expand" }).first().click();
    await expect(page.getByText("responsibility-evidence.pdf")).toBeVisible();

    const fileRow = page.getByText("responsibility-evidence.pdf").locator("..");
    await fileRow.getByRole("button", { name: "Delete" }).click();

    await expect(page.getByText("responsibility-evidence.pdf")).toHaveCount(0);
    await expect(page.getByText("E2E responsibility control")).toBeVisible();
  } finally {
    await deleteVendor(vendor.id);
  }
});
