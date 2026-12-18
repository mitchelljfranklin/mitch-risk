import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";
import { createAssessment } from "@/lib/db/assessments";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import { signInAsAdmin, signInAsViewer } from "./helpers";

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

test("risk register responsibility view hides findings and filters by responsibility status", async ({
  page,
}) => {
  const vendor = await createVendor({
    name: `${VENDOR_PREFIX} Register ${Date.now()}`,
    contactName: "",
    contactEmail: "responsibility-register@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const action = await prisma.customerResponsibilityAction.create({
    data: {
      vendorId: vendor.id,
      controlCode: "E2E-REGISTER-1",
      frameworkName: "E2E Framework",
      controlTitle: "E2E responsibility-only control",
      status: "PENDING",
    },
  });
  const template = await prisma.template.findFirstOrThrow({
    where: { name: "E2E Template" },
    select: { id: true },
  });
  const assessment = await createAssessment(vendor.id, {
    title: `E2E responsibility register ${Date.now()}`,
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  const finding = await prisma.finding.create({
    data: {
      assessmentId: assessment.id,
      severity: "HIGH",
      status: "OPEN",
      title: `E2E findings-only row ${Date.now()}`,
      description: "Visible only in the findings view.",
      controlCodes: [],
    },
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/risk-register?responsibility=1&vendorId=${vendor.id}`);

    await expect(page.getByText(action.controlTitle)).toBeVisible();
    await expect(
      page
        .locator("section")
        .filter({ hasText: action.controlTitle })
        .getByText("Pending", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("progressbar", {
        name: /E2E responsibility-only control/,
      }),
    ).toHaveCount(0);
    await expect(page.getByText(/0 evidence files/)).toBeVisible();
    await expect(page.getByText(/Updated /)).toBeVisible();
    await expect(page.getByText(finding.title)).toHaveCount(0);

    await page.getByRole("combobox", { name: "Status" }).click();
    await expect(page.getByRole("option", { name: "Pending" })).toBeVisible();

    await page.goto(`/risk-register?vendorId=${vendor.id}`);
    await expect(page.getByText(finding.title)).toBeVisible();
    await page.getByRole("button", { name: "Update status" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await expect(
      sheet.getByRole("textbox", { name: "Remediation note" }),
    ).toBeVisible();
    await sheet.getByRole("button", { name: "Cancel" }).click();
    await expect(sheet).toBeHidden();
    await page.getByRole("checkbox", { name: finding.title }).click();
    await expect(
      page.getByRole("combobox", { name: "Set status", exact: true }),
    ).toBeVisible();
  } finally {
    await prisma.finding.delete({ where: { id: finding.id } });
    await deleteVendor(vendor.id);
  }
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
    await page.getByRole("tab", { name: /Responsibilities/ }).click();
    await expect(page).toHaveURL(/tab=responsibilities/);
    await expect(
      page.getByText("Responsibility overview", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("E2E responsibility control")).toBeVisible();

    await expect(page.getByRole("progressbar").first()).toHaveAttribute(
      "aria-valuenow",
      /\d+/,
    );
    const expandButton = page.getByRole("button", { name: "Expand" }).first();
    await expect(expandButton).toHaveAttribute("aria-expanded", "false");
    await expandButton.click();
    await expect(page.getByText("responsibility-evidence.pdf")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Status" })).toBeVisible();
    const assignee = page.getByRole("combobox", { name: "Assigned to" });
    await expect(assignee).toBeVisible();
    await assignee.click();
    await expect(page.getByRole("option", { name: "E2E Admin" })).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Unassigned" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Attachment")).toBeVisible();
    await expect(page.getByLabel("Notes")).toBeVisible();

    const fileLink = page
      .locator('a[href^="/api/attachments/"]')
      .filter({ hasText: "responsibility-evidence.pdf" });
    const fileRow = fileLink.locator("..");
    const deleteButton = fileRow.getByRole("button", { name: "Delete" });
    await deleteButton.click();
    const confirmDialog = page.getByRole("alertdialog");
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(confirmDialog).toBeHidden();
    await expect(fileLink).toBeVisible();

    const beforeDelete =
      await prisma.customerResponsibilityAction.findUniqueOrThrow({
        where: { id: action.id },
        select: { updatedAt: true },
      });
    await deleteButton.click();
    await expect(confirmDialog).toBeVisible();
    await confirmDialog
      .getByRole("button", { name: "Delete", exact: true })
      .click();

    await expect(fileLink).toHaveCount(0);
    await expect
      .poll(async () => {
        const updated =
          await prisma.customerResponsibilityAction.findUniqueOrThrow({
            where: { id: action.id },
            select: { updatedAt: true },
          });
        return updated.updatedAt.getTime();
      })
      .toBeGreaterThan(beforeDelete.updatedAt.getTime());
    await expect(page.getByText("E2E responsibility control")).toBeVisible();
  } finally {
    await deleteVendor(vendor.id);
  }
});

test("uploading responsibility evidence updates the action timestamp", async ({
  page,
}) => {
  const vendor = await createVendor({
    name: `${VENDOR_PREFIX} Upload ${Date.now()}`,
    contactName: "",
    contactEmail: "responsibility-upload@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const action = await prisma.customerResponsibilityAction.create({
    data: {
      vendorId: vendor.id,
      controlCode: "E2E-UPLOAD-1",
      frameworkName: "E2E Framework",
      controlTitle: "E2E upload responsibility control",
      status: "PENDING",
    },
  });
  let uploadedStorageKey: string | null = null;

  try {
    await signInAsAdmin(page);
    await page.goto(`/vendors/${vendor.id}`);
    await page.getByRole("tab", { name: /Responsibilities/ }).click();
    await expect(
      page.getByText("E2E upload responsibility control"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Expand" }).first().click();
    await page.getByLabel("Attachment").setInputFiles({
      name: "responsibility-upload.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n"),
    });
    await page.getByRole("button", { name: "Save", exact: true }).click();

    await expect
      .poll(async () => {
        const updated =
          await prisma.customerResponsibilityAction.findUniqueOrThrow({
            where: { id: action.id },
            select: { updatedAt: true },
          });
        return updated.updatedAt.getTime();
      })
      .toBeGreaterThan(action.updatedAt.getTime());
    const uploaded = await prisma.attachment.findFirstOrThrow({
      where: {
        entityType: "CustomerResponsibilityAction",
        entityId: action.id,
        fileName: "responsibility-upload.pdf",
      },
      select: { id: true, storageKey: true },
    });
    uploadedStorageKey = uploaded.storageKey;
    await expect(page.getByText("responsibility-upload.pdf")).toBeVisible();
  } finally {
    if (uploadedStorageKey) {
      await storage.delete(uploadedStorageKey).catch(() => undefined);
    }
    await prisma.attachment.deleteMany({
      where: {
        entityType: "CustomerResponsibilityAction",
        entityId: action.id,
      },
    });
    await deleteVendor(vendor.id);
  }
});

test("read-only users can expand responsibilities and inspect notes and evidence", async ({
  page,
}) => {
  const vendor = await createVendor({
    name: `${VENDOR_PREFIX} Viewer ${Date.now()}`,
    contactName: "",
    contactEmail: "responsibility-viewer@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const action = await prisma.customerResponsibilityAction.create({
    data: {
      vendorId: vendor.id,
      controlCode: "E2E-READ-1",
      frameworkName: "E2E Framework",
      controlTitle: "E2E read-only responsibility control",
      status: "COMPLETED",
      notes: "Evidence reviewed by the team.",
    },
  });
  const storageKey = toManagedStorageKey(
    `e2e/responsibility-viewer-${Date.now()}.pdf`,
  );
  const contents = Buffer.from("%PDF-1.4\n");
  await storage.save(storageKey, contents);
  await prisma.attachment.create({
    data: {
      entityType: "CustomerResponsibilityAction",
      entityId: action.id,
      fileName: "viewer-evidence.pdf",
      storageKey,
      mimeType: "application/pdf",
      sizeBytes: contents.length,
    },
  });

  try {
    await signInAsViewer(page);
    await page.goto(`/vendors/${vendor.id}`);
    await page.getByRole("tab", { name: /Responsibilities/ }).click();
    await expect(page).toHaveURL(/tab=responsibilities/);
    const expandButton = page.getByRole("button", { name: "Expand" }).first();
    await expect(expandButton).toBeVisible();
    await expandButton.click();
    await expect(
      page.getByText("Evidence reviewed by the team."),
    ).toBeVisible();
    await expect(page.getByText("viewer-evidence.pdf")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  } finally {
    await deleteVendor(vendor.id);
  }
});
