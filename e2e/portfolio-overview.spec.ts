import { expect, test } from "@playwright/test";

import { createUser } from "@/lib/db/users";
import { PERMISSIONS } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { signInAsAdmin, signInAsViewer, waitForAppHydrated } from "./helpers";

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
      await expect(
        page.getByText("Open attention items", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText(/^\d+ critical$/).first()).toBeVisible();
      await expect(
        page.getByRole("button", { name: /Failed emails \(24h\)/i }),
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

      const apiResponse = await page.request.get("/api/v1/dashboard");
      expect(apiResponse.status()).toBe(200);
      const apiData = (await apiResponse.json()) as {
        needsAttention: number;
        attentionBreakdown: Record<string, number>;
      };
      const breakdownValues = Object.values(apiData.attentionBreakdown);
      const breakdownTotal = breakdownValues.reduce(
        (sum, value) => sum + value,
        0,
      );
      expect(apiData.needsAttention).toBe(breakdownTotal);
      const areas = breakdownValues.filter((value) => value > 0).length;
      const itemsLabel =
        apiData.needsAttention === 1
          ? "1 open item"
          : `${apiData.needsAttention} open items`;
      const areasLabel = areas === 1 ? "1 area" : `${areas} areas`;
      await expect(
        page
          .getByText(
            `${itemsLabel} across ${areasLabel} · each row opens its detail sheet`,
          )
          .first(),
      ).toBeVisible();

      const pdfResponse = await page.request.get("/api/dashboard/report");
      expect(pdfResponse.status()).toBe(200);
      expect(pdfResponse.headers()["content-type"]).toContain(
        "application/pdf",
      );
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
        page.getByRole("button", { name: /Failed emails \(24h\)/i }),
      ).toHaveCount(0);
      await expect(
        page.locator('a[href^="/admin/email-tracking"]'),
      ).toHaveCount(0);
      await expect(
        page.getByText("Certificates & contracts", { exact: true }),
      ).toBeVisible();

      const apiResponse = await page.request.get("/api/v1/dashboard");
      expect(apiResponse.status()).toBe(200);
      const apiData = (await apiResponse.json()) as {
        needsAttention: number;
        attentionBreakdown: Record<string, number>;
      };
      const breakdownTotal = Object.values(apiData.attentionBreakdown).reduce(
        (sum, value) => sum + value,
        0,
      );
      expect(apiData.needsAttention).toBe(breakdownTotal);
      expect(apiData.attentionBreakdown.failedEmails).toBe(0);
    } finally {
      await prisma.notificationLog.deleteMany({ where: { id: failedLog.id } });
    }
  });

  test("restricted role sees what analytics are hidden and keeps obligations", async ({
    browser,
  }) => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const role = await prisma.role.create({
      data: {
        name: `E2E Portfolio Restricted ${suffix}`,
        description: "vendors-only",
        permissions: [PERMISSIONS.VENDORS_VIEW],
      },
    });
    const email = `e2e-portfolio-restricted-${suffix}@example.test`;
    await createUser({
      name: "E2E Portfolio Restricted",
      email,
      password: "portfolio-restricted-12345",
      roleId: role.id,
    });
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto("/login");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill("portfolio-restricted-12345");
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.waitForURL("**/dashboard");
      await page.goto("/reports/portfolio");

      await expect(
        page.getByText("Assessment analytics are hidden"),
      ).toBeVisible();
      await expect(
        page.getByText("Certificates & contracts", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Needs attention" }),
      ).toHaveCount(0);
    } finally {
      await context.close();
      await prisma.user.deleteMany({ where: { email } });
      await prisma.role.deleteMany({ where: { id: role.id } });
    }
  });

  test("command palette includes Portfolio overview", async ({ page }) => {
    await signInAsAdmin(page);
    await waitForAppHydrated(page);
    await page.keyboard.press("Control+k");
    const search = page.getByPlaceholder("Search pages...");
    await expect(search).toBeVisible();
    await search.fill("Portfolio overview");
    await expect(
      page.getByRole("option", { name: /Portfolio overview/ }),
    ).toBeVisible();
  });

  test("needs attention rows open slide-over lists without shifting layout", async ({
    page,
  }) => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const vendor = await prisma.vendor.create({
      data: {
        name: `E2E Attention Vendor ${Date.now()}`,
        contactEmail: "e2e-attention-vendor@example.test",
        overallScore: 0.35,
        lastAssessedAt: now,
      },
      select: { id: true, name: true },
    });
    await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "E2E Overdue Assessment 1",
        status: "SENT",
        dueDate: yesterday,
      },
    });
    await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "E2E Overdue Assessment 2",
        status: "IN_PROGRESS",
        dueDate: yesterday,
      },
    });
    await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "E2E Reassessment",
        status: "COMPLETED",
        recurrence: "ANNUAL",
        nextRunAt: nextWeek,
        completedAt: now,
      },
    });
    const submittedAssessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "E2E Submitted Assessment",
        status: "SUBMITTED",
        submittedAt: now,
      },
      select: { id: true },
    });
    const clarificationAssessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "E2E Clarification Assessment",
        status: "IN_PROGRESS",
      },
      select: { id: true },
    });
    const clarificationQuestion = await prisma.assessmentQuestion.create({
      data: {
        assessmentId: clarificationAssessment.id,
        sectionTitle: "General",
        text: "Clarify this answer",
        type: "YES_NO",
        riskWeight: "MEDIUM",
        required: true,
        controlIds: [],
        order: 1,
      },
      select: { id: true },
    });
    await prisma.response.create({
      data: {
        assessmentId: clarificationAssessment.id,
        assessmentQuestionId: clarificationQuestion.id,
        value: "YES",
        isCompliant: true,
        review: {
          create: {
            decision: "CLARIFICATION_REQUESTED",
            note: "Please clarify.",
          },
        },
      },
    });
    const failedEmail = await prisma.notificationLog.create({
      data: {
        type: "TEST",
        sentTo: `e2e-attention-failed-${Date.now()}@example.test`,
        subject: "E2E attention failed email",
        status: "FAILED",
      },
      select: { id: true, sentTo: true },
    });

    try {
      await signInAsAdmin(page);
      await page.goto("/reports/portfolio");

      const attentionCard = page
        .getByRole("heading", { name: "Needs attention", exact: true })
        .locator("xpath=ancestor::section");
      await expect(attentionCard).toBeVisible();
      await expect(
        attentionCard.getByRole("columnheader", { name: "Area" }),
      ).toBeVisible();
      await expect(
        attentionCard.getByRole("columnheader", { name: "What" }),
      ).toBeVisible();
      await expect(
        attentionCard.getByRole("columnheader", { name: "Count" }),
      ).toBeVisible();
      await expect(
        attentionCard.getByText("Submitted assessments waiting for review"),
      ).toBeVisible();
      await expect(
        attentionCard.getByText("Past due and not completed"),
      ).toBeVisible();
      const initialBox = await attentionCard.boundingBox();
      if (!initialBox) throw new Error("attention card box missing");

      const belowThresholdButton = attentionCard.getByRole("button", {
        name: /Below score threshold/,
      });
      await belowThresholdButton.click();
      const belowThresholdDialog = page.getByRole("dialog");
      await expect(belowThresholdDialog).toBeVisible();
      await expect(
        belowThresholdDialog.getByRole("heading", {
          name: /Below score threshold/,
        }),
      ).toBeVisible();
      await expect(belowThresholdDialog.getByText(vendor.name)).toBeVisible();
      await expect(
        belowThresholdDialog.getByRole("link", {
          name: "View vendors by score",
        }),
      ).toHaveAttribute("href", "/vendors?sort=score-asc");
      await page.keyboard.press("Escape");
      await expect(belowThresholdDialog).toHaveCount(0);
      await expect(belowThresholdButton).toBeFocused();

      const afterBox = await attentionCard.boundingBox();
      if (!afterBox) throw new Error("attention card box missing after sheet");
      for (const key of ["x", "y", "width", "height"] as const) {
        expect(afterBox[key]).toBeCloseTo(initialBox[key], 0);
      }

      const overdueButton = attentionCard.getByRole("button", {
        name: /Overdue assessments/,
      });
      await expect(overdueButton).toHaveAttribute(
        "aria-label",
        /Overdue assessments.*\(2\)/,
      );
      await attentionCard.getByText("Past due and not completed").click();
      const overdueDialog = page.getByRole("dialog");
      await expect(overdueDialog).toBeVisible();
      await expect(
        overdueDialog.getByRole("heading", {
          name: "Overdue assessments (2)",
        }),
      ).toBeVisible();
      await expect(overdueDialog.getByText(vendor.name)).toBeVisible();
      await expect(
        overdueDialog.getByText("2 overdue assessments"),
      ).toBeVisible();
      await expect(
        overdueDialog.getByRole("link", {
          name: "View all overdue assessments",
        }),
      ).toHaveAttribute("href", "/assessments?scope=overdue");
      await page.keyboard.press("Escape");
      await expect(overdueDialog).toHaveCount(0);
      await expect(overdueButton).toBeFocused();

      await attentionCard
        .getByRole("button", { name: /Reassessments due or overdue/ })
        .click();
      const reassessmentDialog = page.getByRole("dialog");
      await expect(reassessmentDialog).toBeVisible();
      await expect(
        reassessmentDialog.getByText("E2E Reassessment ·", { exact: false }),
      ).toBeVisible();
      await expect(
        reassessmentDialog.getByRole("link", { name: "View assessments" }),
      ).toHaveAttribute("href", "/assessments");
      await page.keyboard.press("Escape");
      await expect(reassessmentDialog).toHaveCount(0);

      const unreviewedButton = attentionCard.getByRole("button", {
        name: /Unreviewed submissions/,
      });
      await unreviewedButton.click();
      const unreviewedDialog = page.getByRole("dialog");
      await expect(unreviewedDialog).toBeVisible();
      await expect(
        unreviewedDialog.getByRole("heading", {
          name: /Unreviewed submissions/,
        }),
      ).toBeVisible();
      await expect(
        unreviewedDialog.getByText("E2E Submitted Assessment"),
      ).toBeVisible();
      await expect(
        unreviewedDialog.getByRole("link", {
          name: /E2E Submitted Assessment/,
        }),
      ).toHaveAttribute("href", `/assessments/${submittedAssessment.id}`);
      await expect(
        unreviewedDialog.getByRole("link", {
          name: "View submitted assessments",
        }),
      ).toHaveAttribute("href", "/assessments?status=SUBMITTED");
      await page.keyboard.press("Escape");
      await expect(unreviewedDialog).toHaveCount(0);
      await expect(unreviewedButton).toBeFocused();

      const clarificationsButton = attentionCard.getByRole("button", {
        name: /Clarifications awaiting vendor/,
      });
      await clarificationsButton.click();
      const clarificationsDialog = page.getByRole("dialog");
      await expect(clarificationsDialog).toBeVisible();
      await expect(
        clarificationsDialog.getByText("E2E Clarification Assessment"),
      ).toBeVisible();
      await expect(
        clarificationsDialog.getByRole("link", {
          name: /E2E Clarification Assessment/,
        }),
      ).toHaveAttribute("href", `/assessments/${clarificationAssessment.id}`);
      await expect(
        clarificationsDialog.getByRole("link", { name: "View assessments" }),
      ).toHaveAttribute("href", "/assessments");
      await page.keyboard.press("Escape");
      await expect(clarificationsDialog).toHaveCount(0);
      await expect(clarificationsButton).toBeFocused();

      const failedEmailsButton = attentionCard.getByRole("button", {
        name: /Failed emails \(24h\)/i,
      });
      await failedEmailsButton.click();
      const failedEmailsDialog = page.getByRole("dialog");
      await expect(failedEmailsDialog).toBeVisible();
      await expect(
        failedEmailsDialog.getByText(failedEmail.sentTo),
      ).toBeVisible();
      await expect(
        failedEmailsDialog.getByRole("link", {
          name: new RegExp(
            failedEmail.sentTo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
          ),
        }),
      ).toHaveAttribute(
        "href",
        `/admin/email-tracking?status=FAILED&recipient=${encodeURIComponent(failedEmail.sentTo)}`,
      );
      await expect(
        failedEmailsDialog.getByRole("link", { name: "Email tracking" }),
      ).toHaveAttribute("href", "/admin/email-tracking?status=FAILED");
      await page.keyboard.press("Escape");
      await expect(failedEmailsDialog).toHaveCount(0);
      await expect(failedEmailsButton).toBeFocused();
    } finally {
      await prisma.notificationLog.deleteMany({
        where: { id: failedEmail.id },
      });
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });

  test("certificates and contracts previews three rows and opens the full sheet", async ({
    page,
  }) => {
    const now = new Date();
    const vendor = await prisma.vendor.create({
      data: {
        name: `E2E Obligations Vendor ${Date.now()}`,
        contactEmail: "e2e-obligations-vendor@example.test",
      },
      select: { id: true },
    });
    const certificateNames = [
      "E2E Certificate 1",
      "E2E Certificate 2",
      "E2E Certificate 3",
      "E2E Certificate 4",
    ];
    for (const [index, name] of certificateNames.entries()) {
      await prisma.vendorCertification.create({
        data: {
          vendorId: vendor.id,
          name,
          expiresDate: new Date(
            now.getTime() + (index + 1) * 24 * 60 * 60 * 1000,
          ),
        },
      });
    }

    try {
      await signInAsAdmin(page);
      await page.goto("/reports/portfolio");

      const obligationsCard = page
        .getByRole("heading", {
          name: "Certificates & contracts",
          exact: true,
        })
        .locator("xpath=ancestor::section");
      await expect(obligationsCard).toBeVisible();
      await expect(obligationsCard.locator('a[href^="/vendors/"]')).toHaveCount(
        3,
      );
      await expect(obligationsCard.getByText("E2E Certificate 4")).toHaveCount(
        0,
      );

      const viewAllButton = obligationsCard.getByRole("button", {
        name: /View all \(\d+\)/,
      });
      await expect(viewAllButton).toBeVisible();
      const initialBox = await obligationsCard.boundingBox();
      if (!initialBox) throw new Error("obligations card box missing");

      await viewAllButton.click();
      const obligationsDialog = page.getByRole("dialog");
      await expect(obligationsDialog).toBeVisible();
      await expect(
        obligationsDialog.getByRole("heading", {
          name: /Certificates & contracts \(\d+\)/,
        }),
      ).toBeVisible();
      for (const name of certificateNames) {
        await expect(obligationsDialog.getByText(name)).toBeVisible();
      }

      await page.keyboard.press("Escape");
      await expect(obligationsDialog).toHaveCount(0);
      await expect(viewAllButton).toBeFocused();
      const afterBox = await obligationsCard.boundingBox();
      if (!afterBox)
        throw new Error("obligations card box missing after sheet");
      for (const key of ["x", "y", "width", "height"] as const) {
        expect(afterBox[key]).toBeCloseTo(initialBox[key], 0);
      }
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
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
