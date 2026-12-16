import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";
import { signInAsAdmin, signInAsViewer } from "./helpers";

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function createFailedEmailLog() {
  return prisma.notificationLog.create({
    data: {
      type: "TEST",
      sentTo: "e2e-portfolio-failed@example.test",
      subject: "E2E portfolio failed email",
      status: "FAILED",
    },
    select: { id: true },
  });
}

test.describe("Portfolio overview", () => {
  test("admin sees portfolio analytics and the PDF action", async ({
    page,
  }) => {
    const failedLog = await createFailedEmailLog();
    const now = new Date();
    const vendor = await prisma.vendor.create({
      data: {
        name: `E2E Portfolio Vendor ${Date.now()}`,
        contactEmail: "e2e-portfolio-vendor@example.test",
        tier: "HIGH",
        overallScore: 0.8,
        lastAssessedAt: now,
      },
      select: { id: true },
    });
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "E2E Portfolio Assessment",
        status: "COMPLETED",
        score: 0.8,
        sentAt: now,
        submittedAt: now,
        completedAt: now,
      },
      select: { id: true },
    });
    await prisma.finding.create({
      data: {
        assessmentId: assessment.id,
        severity: "CRITICAL",
        status: "OPEN",
        title: "E2E portfolio finding",
        description: "E2E portfolio finding",
        createdAt: now,
      },
    });
    try {
      await signInAsAdmin(page);
      await page.goto("/reports/portfolio");

      await expect(
        page.getByRole("heading", { name: "Portfolio overview" }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Portfolio overview", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Download portfolio report as PDF" }),
      ).toHaveAttribute("href", "/api/dashboard/report");
      await expect(page.getByText(/Needs attention/).first()).toBeVisible();
      await expect(page.getByText(/^\d+ critical$/).first()).toBeVisible();
      await expect(
        page.getByRole("link", { name: /failed email/i }),
      ).toBeVisible();
      await expect(page.getByText("Portfolio health")).toBeVisible();
      await expect(
        page.getByText(/Thresholds: Green ≥ \d+%, Amber ≥ \d+%/),
      ).toBeVisible();
      await expect(
        page.getByRole("img", { name: /Portfolio health: Green/ }),
      ).toBeVisible();
      await expect(page.getByText(/vendors · \d+%/).first()).toBeVisible();
      await expect(
        page.getByRole("link", { name: /Critical: \d+ open/ }),
      ).toHaveAttribute("href", "/risk-register?status=OPEN&severity=CRITICAL");
      await expect(
        page.locator('a[href^="/assessments?status="]').first(),
      ).toBeVisible();
      await expect(page.locator('a[href="/vendors?tier=HIGH"]')).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Coverage" }),
      ).toBeVisible();
      await expect(
        page.getByText("Not assessed in last 12 months", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("Assessment status")).toBeVisible();
      await expect(page.getByText("Highest-risk vendors")).toBeVisible();
      await expect(
        page.getByText("Certificates & contracts", { exact: true }),
      ).toBeVisible();
    } finally {
      await prisma.notificationLog.deleteMany({ where: { id: failedLog.id } });
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });

  test("viewer can access portfolio overview in read-only mode", async ({
    page,
  }) => {
    const failedLog = await createFailedEmailLog();
    try {
      await signInAsViewer(page);
      await page.goto("/reports/portfolio");

      await expect(
        page.getByRole("heading", { name: "Portfolio overview" }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Download portfolio report as PDF" }),
      ).toBeVisible();
      await expect(page.getByText(/Needs attention/).first()).toBeVisible();
      await expect(
        page.getByText("Average score", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: /failed email/i }),
      ).toHaveCount(0);
      await expect(
        page.locator('a[href^="/admin/email-tracking"]'),
      ).toHaveCount(0);
      await expect(
        page.getByText("Certificates & contracts", { exact: true }),
      ).toBeVisible();
    } finally {
      await prisma.notificationLog.deleteMany({ where: { id: failedLog.id } });
    }
  });

  test("command palette includes Portfolio overview", async ({ page }) => {
    await signInAsAdmin(page);
    await page.keyboard.press("Control+k");
    const search = page.getByPlaceholder("Search pages...");
    await expect(search).toBeVisible();
    await search.fill("Portfolio overview");
    await expect(
      page.getByRole("option", { name: /Portfolio overview/ }),
    ).toBeVisible();
  });

  test("analytics cards avoid squashing at medium widths", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await signInAsAdmin(page);
    await page.goto("/reports/portfolio");

    const healthCard = page
      .getByRole("heading", { name: "Portfolio health" })
      .locator("xpath=ancestor::section");
    const riskCard = page
      .getByRole("heading", { name: "Risk by tier" })
      .locator("xpath=ancestor::section");
    const coverageCard = page
      .getByRole("heading", { name: "Coverage" })
      .locator("xpath=ancestor::section");
    await expect(healthCard).toBeVisible();
    await expect(riskCard).toBeVisible();
    await expect(coverageCard).toBeVisible();

    const [healthBox, riskBox, coverageBox] = await Promise.all([
      healthCard.boundingBox(),
      riskCard.boundingBox(),
      coverageCard.boundingBox(),
    ]);
    if (!healthBox || !riskBox || !coverageBox) {
      throw new Error("analytics card boxes missing");
    }
    expect(Math.abs(healthBox.y - riskBox.y)).toBeLessThan(5);
    expect(coverageBox.y).toBeGreaterThanOrEqual(
      healthBox.y + healthBox.height,
    );
    expect(coverageBox.width).toBeGreaterThan(healthBox.width * 1.5);

    const pageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(pageOverflow).toBeLessThanOrEqual(1);
  });
});
