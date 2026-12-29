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

  await expect(
    page.getByText("Findings", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Every finding across your vendors in one place · sorted by priority",
    ),
  ).toBeVisible();
  await expect(
    page.getByText("Filter to critical open findings", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Filters & sorting help" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear" })).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Filter findings by status" }),
  ).toContainText("All statuses");
  await expect(
    page.getByRole("combobox", { name: "Filter findings by severity" }),
  ).toContainText("All severities");
  await expect(
    page.locator('a[href="/risk-register?status=OPEN"]'),
  ).toBeVisible();
  await expect(
    page.locator('a[href="/risk-register?status=OPEN&severity=CRITICAL"]'),
  ).toBeVisible();
  await expect(
    page.locator('a[href="/risk-register?status=REMEDIATED"]'),
  ).toBeVisible();
  await expect(
    page.locator('a[href="/risk-register?status=RISK_ACCEPTED"]'),
  ).toBeVisible();

  await page.getByRole("combobox", { name: "Sort findings" }).click();
  const priorityOption = page.getByRole("option", {
    name: "Priority: open first, then severity",
  });
  await expect(priorityOption).toBeVisible();
  const optionTextBox = await priorityOption
    .locator("span")
    .last()
    .boundingBox();
  const optionCheckBox = await priorityOption.locator("svg").boundingBox();
  if (!optionTextBox || !optionCheckBox) {
    throw new Error("sort option geometry missing");
  }
  expect(optionTextBox.x + optionTextBox.width).toBeLessThanOrEqual(
    optionCheckBox.x,
  );
  await page.keyboard.press("Escape");

  await page
    .getByRole("combobox", { name: "Filter findings by severity" })
    .click();
  await page.getByRole("option", { name: "Critical" }).click();
  await expect(page).toHaveURL(/severity=CRITICAL/);
  await expectDocumentAlive(page);

  await page
    .getByRole("combobox", { name: "Filter findings by severity" })
    .click();
  await page.getByRole("option", { name: "All severities" }).click();
  await expect(page).not.toHaveURL(/severity=/);
  await expectDocumentAlive(page);

  await page.getByRole("button", { name: /Customer responsibilities/ }).click();
  await expect(page).toHaveURL(/responsibility=1/);
  await expectDocumentAlive(page);
  await expect(
    page.getByRole("heading", { level: 1, name: "Customer responsibilities" }),
  ).toBeVisible();
  await expect(
    page.getByText("Your obligations", { exact: true }),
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
  const question = await prisma.assessmentQuestion.create({
    data: {
      assessmentId: assessment.id,
      sectionTitle: "General",
      text: "Is MFA enforced?",
      type: "YES_NO",
      riskWeight: "HIGH",
      required: true,
      expectedAnswer: "YES",
      controlIds: [],
      order: 1,
    },
    select: { id: true },
  });
  const response = await prisma.response.create({
    data: {
      assessmentId: assessment.id,
      assessmentQuestionId: question.id,
      value: "NO",
      isCompliant: false,
    },
    select: { id: true },
  });
  const finding = await prisma.finding.create({
    data: {
      assessmentId: assessment.id,
      responseId: response.id,
      severity: "CRITICAL",
      status: "OPEN",
      title: `E2E Bulk Finding ${timestamp}`,
      description: "Bulk update fixture.",
      controlCodes: ["A.5.17"],
      createdAt: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000),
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
    await expect(page.getByText("A.5.17", { exact: true })).toBeVisible();
    await expect(page.getByText("Open 12 days", { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        "Suggested next step: request remediation evidence and record the outcome in a remediation note.",
      ),
    ).toBeVisible();
    await expect(
      page.getByText("Assessment answer: Critical weight · Expected YES", {
        exact: true,
      }),
    ).toBeVisible();
    await checkbox.click();
    await expect(
      page.getByText("1 selected on this page", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("· 1 selected", { exact: true })).toBeVisible();
    await expect(selectAll).toHaveAttribute("aria-checked", "true");

    await page.getByRole("button", { name: "Clear selection" }).click();
    await expect(
      page.getByText("1 selected on this page", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("· 1 selected", { exact: true })).toHaveCount(
      0,
    );
    await expect(checkbox).toHaveAttribute("aria-checked", "false");

    await selectAll.click();
    await expect(checkbox).toHaveAttribute("aria-checked", "true");
    const toolbar = page
      .getByText("1 selected on this page", { exact: true })
      .locator("..");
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
    await expect(
      page.getByText("1 selected on this page", { exact: true }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Update status" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    const severityBadge = sheet.getByText("Critical", { exact: true });
    await expect(severityBadge).toBeVisible();
    const closeButton = sheet.getByRole("button", {
      name: "Close",
      exact: true,
    });
    const [badgeBox, closeBox] = await Promise.all([
      severityBadge.boundingBox(),
      closeButton.boundingBox(),
    ]);
    if (!badgeBox || !closeBox) throw new Error("sheet header boxes missing");
    expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(closeBox.x);
    await expect(
      sheet.getByRole("textbox", { name: "Risk acceptance rationale" }),
    ).toBeVisible();
    await sheet.getByRole("combobox").click();
    await page.getByRole("option", { name: "Remediated" }).click();
    await sheet
      .getByRole("textbox", { name: "Remediation note" })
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

    const resolvedBeforeBulk = await prisma.finding.findUniqueOrThrow({
      where: { id: finding.id },
    });
    await page.reload();
    await expect(checkbox).toBeVisible();
    await selectAll.click();
    const secondToolbar = page
      .getByText("1 selected on this page", { exact: true })
      .locator("..");
    await secondToolbar.getByRole("combobox").click();
    await page.getByRole("option", { name: "Risk accepted" }).click();
    await secondToolbar
      .getByRole("button", { name: "Update 1 finding" })
      .click();
    const secondDialog = page.getByRole("alertdialog");
    await expect(secondDialog).toBeVisible();
    await secondDialog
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
    const preserved = await prisma.finding.findUniqueOrThrow({
      where: { id: finding.id },
    });
    expect(preserved.resolutionNote).toBe("Evidence verified by reviewer.");
    expect(preserved.resolvedAt).toEqual(resolvedBeforeBulk.resolvedAt);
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
