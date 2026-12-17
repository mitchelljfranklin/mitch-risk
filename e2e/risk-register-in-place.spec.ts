import { expect, test } from "@playwright/test";

import { createAssessment } from "@/lib/db/assessments";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";

import {
  expectDocumentAlive,
  markDocumentAlive,
  signInAsAdmin,
} from "./helpers";

test("risk register filters and responsibility mode update without a document reload", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/risk-register");
  await markDocumentAlive(page);

  await page
    .getByRole("combobox", { name: "Filter findings by severity" })
    .click();
  await page.getByRole("option", { name: "Critical" }).click();
  await expect(page).toHaveURL(/severity=CRITICAL/);
  await expectDocumentAlive(page);

  await page.getByRole("button", { name: /Customer responsibilities/ }).click();
  await expect(page).toHaveURL(/responsibility=1/);
  await expectDocumentAlive(page);
  await expect(
    page.getByRole("heading", { level: 1, name: "Customer Responsibility" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Download PDF" })).toHaveCount(0);

  await page.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "Pending" }).click();
  await expect(page).toHaveURL(/responsibilityStatus=PENDING/);
  await expectDocumentAlive(page);

  await page.getByRole("button", { name: /^Findings/ }).click();
  await expect(page).not.toHaveURL(/responsibility=1/);
  await expect(page).not.toHaveURL(/responsibilityStatus/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Risk register" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Download PDF" })).toBeVisible();
  await expectDocumentAlive(page);
});

test("bulk finding selection clears and applies a status update", async ({
  page,
}) => {
  const timestamp = Date.now();
  const vendor = await createVendor({
    name: `E2E Bulk Findings ${timestamp}`,
    contactName: "",
    contactEmail: "bulk-findings@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const template = await prisma.template.findFirstOrThrow({
    where: { name: "E2E Template" },
    select: { id: true },
  });
  const assessment = await createAssessment(vendor.id, {
    title: `E2E Bulk Findings Assessment ${timestamp}`,
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  const finding = await prisma.finding.create({
    data: {
      assessmentId: assessment.id,
      severity: "HIGH",
      status: "OPEN",
      title: `E2E Bulk Finding ${timestamp}`,
      description: "Bulk update fixture.",
      controlCodes: [],
    },
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/risk-register?vendorId=${vendor.id}`);

    const checkbox = page.getByRole("checkbox", { name: finding.title });
    const selectAll = page.getByRole("checkbox", {
      name: "Select all on this page",
    });
    await expect(checkbox).toBeVisible();
    await expect(selectAll).toBeVisible();
    await checkbox.click();
    await expect(page.getByText("1 selected", { exact: true })).toBeVisible();
    await expect(selectAll).toHaveAttribute("aria-checked", "true");

    await page.getByRole("button", { name: "Clear selection" }).click();
    await expect(page.getByText("1 selected", { exact: true })).toHaveCount(0);
    await expect(checkbox).toHaveAttribute("aria-checked", "false");

    await selectAll.click();
    await expect(checkbox).toHaveAttribute("aria-checked", "true");
    const toolbar = page.getByText("1 selected", { exact: true }).locator("..");
    await toolbar.getByRole("combobox").click();
    await page.getByRole("option", { name: "Risk accepted" }).click();
    await toolbar.getByRole("button", { name: "Update 1 finding" }).click();

    const confirmDialog = page.getByRole("alertdialog");
    await expect(confirmDialog).toBeVisible();
    await confirmDialog
      .getByRole("button", { name: "Apply", exact: true })
      .click();

    await expect
      .poll(async () => {
        const updated = await prisma.finding.findUnique({
          where: { id: finding.id },
          select: { status: true },
        });
        return updated?.status;
      })
      .toBe("RISK_ACCEPTED");
    await expect(page.getByText("1 selected", { exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "Update status" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await sheet.getByRole("combobox").click();
    await page.getByRole("option", { name: "Remediated" }).click();
    await sheet
      .getByRole("textbox", {
        name: "Remediation note / risk acceptance rationale",
      })
      .fill("Evidence verified by reviewer.");
    await sheet.getByRole("button", { name: "Save status" }).click();
    await expect(sheet).toBeHidden();
    await expect
      .poll(async () => {
        const updated = await prisma.finding.findUnique({
          where: { id: finding.id },
          select: { status: true, resolutionNote: true },
        });
        return updated;
      })
      .toEqual({
        status: "REMEDIATED",
        resolutionNote: "Evidence verified by reviewer.",
      });
    await expect(
      page.getByText("Evidence verified by reviewer."),
    ).toBeVisible();
  } finally {
    await prisma.finding.deleteMany({ where: { id: finding.id } });
    await deleteVendor(vendor.id);
  }
});

test("same-route navigation resets the responsibility mode", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/risk-register?responsibility=1");
  await expect(page.locator("#responsibilityStatus")).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Filter findings by status" }),
  ).toHaveCount(0);

  await page.locator('a[href="/risk-register"]').first().click();
  await expect(page).toHaveURL(/\/risk-register$/);
  await expect(page.locator("#responsibilityStatus")).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Filter findings by status" }),
  ).toBeVisible();
});
