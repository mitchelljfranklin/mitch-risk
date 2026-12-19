import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";
import { signInAsAdmin } from "./helpers";

test.afterAll(async () => {
  await prisma.$disconnect();
});

test.describe("Dashboard overview", () => {
  test("Risk posture toggles between score and findings", async ({ page }) => {
    const completedAt = new Date();
    const vendor = await prisma.vendor.create({
      data: {
        name: `E2E Dashboard Score Vendor ${Date.now()}`,
        contactEmail: "e2e-dashboard-score@example.test",
      },
      select: { id: true },
    });
    await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "E2E Dashboard Score Assessment",
        status: "COMPLETED",
        score: 0.8,
        sentAt: completedAt,
        submittedAt: completedAt,
        completedAt,
      },
    });

    try {
      await signInAsAdmin(page);
      await page.goto("/dashboard");

      const scoreButton = page.getByRole("button", {
        name: "Score",
        exact: true,
      });
      const findingsButton = page.getByRole("button", {
        name: "Findings",
        exact: true,
      });
      const postureChart = page.locator(
        '[data-slot="chart"][role="img"][aria-label^="Risk posture"]',
      );

      await expect(scoreButton).toHaveAttribute("aria-pressed", "true");
      await expect(postureChart).toBeVisible();
      await expect(postureChart).toHaveAttribute(
        "aria-label",
        /Risk posture average score over the last 12 months:/,
      );
      await expect(postureChart).toHaveAttribute("aria-label", /Target \d+%/);
      await expect(page.locator(".recharts-reference-line line")).toHaveCount(
        1,
      );
      await expect(page.locator(".recharts-area-dot").first()).toBeVisible();

      await findingsButton.click();
      await expect(findingsButton).toHaveAttribute("aria-pressed", "true");
      await expect(scoreButton).toHaveAttribute("aria-pressed", "false");
      await expect(postureChart).toHaveAttribute(
        "aria-label",
        /Risk posture findings over the last 12 months:/,
      );
      await expect(page.getByText("New findings").first()).toBeVisible();

      await scoreButton.click();
      await expect(scoreButton).toHaveAttribute("aria-pressed", "true");
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });

  test("mobile recent assessments keeps an assessment link visible", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAsAdmin(page);
    await page.goto("/dashboard");

    const recentCard = page
      .getByRole("heading", { name: "Recent assessments" })
      .locator("xpath=ancestor::section");
    await expect(
      recentCard.locator('a[href^="/assessments/"]').first(),
    ).toBeVisible();
  });
});
