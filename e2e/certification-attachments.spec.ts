import { expect, test } from "@playwright/test";

import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { listFrameworksWithSharedControls } from "@/lib/db/frameworks";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";

import { signInAsAdmin } from "./helpers";

const VENDOR_PREFIX = "E2E Certification Attachment";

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

test("editing a certification hydrates its framework and compliance state", async ({
  page,
}) => {
  const frameworks = await listFrameworksWithSharedControls();
  expect(frameworks.length).toBeGreaterThan(0);
  const framework = frameworks[0]!;
  const vendor = await createVendor({
    name: `${VENDOR_PREFIX} Hydrate ${Date.now()}`,
    contactName: "",
    contactEmail: "certification-hydrate@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  await prisma.vendorCertification.create({
    data: {
      vendorId: vendor.id,
      name: "Hydrated Certification",
      expiresDate: new Date("2030-01-01"),
      frameworkName: framework.name,
    },
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/vendors/${vendor.id}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();

    const sheet = page.getByRole("dialog");
    await expect(
      sheet.getByRole("checkbox", { name: "Compliance actions required" }),
    ).toBeChecked();
    await expect(
      sheet.getByRole("combobox", { name: "Select a framework..." }),
    ).toContainText(framework.name);
  } finally {
    await deleteVendor(vendor.id);
  }
});

test("editing a certification keeps a retired stored framework visible", async ({
  page,
}) => {
  const vendor = await createVendor({
    name: `${VENDOR_PREFIX} Retired ${Date.now()}`,
    contactName: "",
    contactEmail: "certification-retired@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  await prisma.vendorCertification.create({
    data: {
      vendorId: vendor.id,
      name: "Retired Framework Certification",
      expiresDate: new Date("2030-01-01"),
      frameworkName: "Retired Framework Name",
    },
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/vendors/${vendor.id}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();

    const sheet = page.getByRole("dialog");
    await expect(
      sheet.getByRole("checkbox", { name: "Compliance actions required" }),
    ).toBeChecked();
    await expect(
      sheet.getByRole("combobox", { name: "Select a framework..." }),
    ).toContainText("Retired Framework Name");
  } finally {
    await deleteVendor(vendor.id);
  }
});

test("removing a certification attachment deletes it from the editor", async ({
  page,
}) => {
  const vendor = await createVendor({
    name: `${VENDOR_PREFIX} ${Date.now()}`,
    contactName: "",
    contactEmail: "certification-attachment@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const certification = await prisma.vendorCertification.create({
    data: {
      vendorId: vendor.id,
      name: "E2E Certification",
      expiresDate: new Date("2030-01-01"),
    },
  });
  const storageKey = toManagedStorageKey(`e2e/certification-${Date.now()}.pdf`);
  const contents = Buffer.from("%PDF-1.4\n");
  await storage.save(storageKey, contents);
  const attachment = await prisma.attachment.create({
    data: {
      entityType: "VendorCertification",
      entityId: certification.id,
      fileName: "certification-evidence.pdf",
      storageKey,
      mimeType: "application/pdf",
      sizeBytes: contents.length,
    },
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/vendors/${vendor.id}`);

    const certificationsSection = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Certifications & attestations" }),
    });
    await expect(
      certificationsSection.getByText("E2E Certification", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Edit", exact: true }).click();

    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("certification-evidence.pdf")).toBeVisible();
    await expect(
      sheet.getByRole("checkbox", { name: "Compliance actions required" }),
    ).toBeVisible();
    await sheet
      .getByRole("checkbox", { name: "Compliance actions required" })
      .click();
    await expect(
      sheet.getByRole("combobox", { name: "Select a framework..." }),
    ).toBeVisible();
    const attachmentRow = sheet
      .locator('a[href^="/api/attachments/"]')
      .locator("..");
    await attachmentRow
      .getByRole("button", { name: "Delete", exact: true })
      .click();

    await expect(sheet.getByText("certification-evidence.pdf")).toHaveCount(0);
    await expect
      .poll(async () =>
        prisma.attachment.findUnique({ where: { id: attachment.id } }),
      )
      .toBeNull();
  } finally {
    await deleteVendor(vendor.id);
  }
});
