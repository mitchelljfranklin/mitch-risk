import { expect, test } from "@playwright/test";

import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";

import { signInAsAdmin } from "./helpers";

const VENDOR_PREFIX = "E2E Vendor Attachments";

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

test("vendor attachments support keyboard browsing and confirmed deletion", async ({
  page,
}) => {
  const vendor = await createVendor({
    name: `${VENDOR_PREFIX} ${Date.now()}`,
    contactName: "",
    contactEmail: "vendor-attachments@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const storageKey = toManagedStorageKey(
    `e2e/vendor-attachment-${Date.now()}.pdf`,
  );
  const contents = Buffer.from("%PDF-1.4\n");
  await storage.save(storageKey, contents);
  const attachment = await prisma.attachment.create({
    data: {
      entityType: "Vendor",
      entityId: vendor.id,
      fileName: "vendor-contract.pdf",
      storageKey,
      mimeType: "application/pdf",
      sizeBytes: contents.length,
    },
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/vendors/${vendor.id}/edit`);

    const editCard = page
      .locator("section")
      .filter({ has: page.getByLabel("Vendor name") });
    const attachmentLink = editCard.getByRole("link", {
      name: /vendor-contract\.pdf/,
    });
    await expect(attachmentLink).toBeVisible();
    const removeButton = page.getByRole("button", {
      name: "Remove attachment",
    });
    await removeButton.click();
    const confirmDialog = page.getByRole("alertdialog");
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(confirmDialog).toBeHidden();
    await expect(attachmentLink).toBeVisible();

    await removeButton.click();
    await expect(confirmDialog).toBeVisible();
    await confirmDialog
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(attachmentLink).toHaveCount(0);
    await expect
      .poll(async () =>
        prisma.attachment.findUnique({ where: { id: attachment.id } }),
      )
      .toBeNull();

    const fileInput = page.getByLabel("Drop a file or click to browse");
    await expect(fileInput).toHaveClass(/sr-only/);
    await expect(fileInput).toHaveAttribute("required", "");
    await fileInput.focus();
    const fileChooserPromise = page.waitForEvent("filechooser");
    await page.keyboard.press("Space");
    const fileChooser = await fileChooserPromise;
    expect(fileChooser.isMultiple()).toBe(false);
  } finally {
    await deleteVendor(vendor.id);
  }
});
