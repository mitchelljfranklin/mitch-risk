import { expect, test } from "@playwright/test";

import { signInAsAdmin } from "./helpers";
import { prisma } from "@/lib/prisma";

const SCREENSHOT_DIR = "docs/screenshots";
const SCREENSHOT_VIEWPORT = { width: 1600, height: 1000 };
const SETTLE_TIMEOUT = 5000;

test.skip(process.env.CI === "true", "docs screenshots are generated locally");

test.describe.configure({ timeout: 120_000 });

test.use({ viewport: SCREENSHOT_VIEWPORT });

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function waitForPageReady(page: import("@playwright/test").Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(
    () => document.querySelector('[data-slot="skeleton"]') === null,
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(SETTLE_TIMEOUT);
}

async function capture(page: import("@playwright/test").Page, name: string) {
  await waitForPageReady(page);
  await page.screenshot({
    path: `${SCREENSHOT_DIR}/${name}.png`,
  });
}

async function signIn(page: import("@playwright/test").Page) {
  await signInAsAdmin(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

async function captureDashboard(page: import("@playwright/test").Page) {
  await signIn(page);
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Vendor risk overview" }),
  ).toBeVisible();
  await expect(page.getByText(/\d+ vendors tracked/).first()).toBeVisible();
  await capture(page, "dashboard");
}

async function capturePortfolio(page: import("@playwright/test").Page) {
  await signIn(page);
  await page.goto("/reports/portfolio");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await capture(page, "portfolio");
}

async function vendorIdForScreenshots(): Promise<string> {
  const findingVendors = await prisma.finding.groupBy({
    by: ["assessmentId"],
    _count: { _all: true },
    orderBy: { _count: { assessmentId: "desc" } },
    take: 25,
  });
  for (const row of findingVendors) {
    const assessment = await prisma.assessment.findUnique({
      where: { id: row.assessmentId },
      select: {
        score: true,
        status: true,
        vendor: { select: { id: true, name: true } },
      },
    });
    if (
      assessment?.vendor.name.startsWith("Demo ") &&
      assessment.status === "COMPLETED" &&
      assessment.score !== null &&
      assessment.score < 0.85
    ) {
      return assessment.vendor.id;
    }
  }
  throw new Error(
    "No demo vendor with findings and completed assessment found",
  );
}

async function captureVendorTabs(
  page: import("@playwright/test").Page,
  slugPrefix: string,
) {
  await signIn(page);
  const vendorId = await vendorIdForScreenshots();
  await page.goto(`/vendors/${vendorId}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await capture(page, slugPrefix);

  await page.getByRole("tab", { name: "Compliance" }).click();
  await expect(page.getByRole("tab", { name: "Compliance" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await capture(page, `${slugPrefix}-compliance`);

  await page.getByRole("tab", { name: "Findings" }).click();
  await expect(page.getByRole("tab", { name: "Findings" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await capture(page, `${slugPrefix}-findings`);
}

async function captureAssessmentReview(page: import("@playwright/test").Page) {
  await signIn(page);
  const assessment = await prisma.assessment.findFirst({
    where: {
      status: "COMPLETED",
      vendor: { name: { startsWith: "Demo " } },
    },
    orderBy: { completedAt: "desc" },
    select: { id: true },
  });
  if (!assessment) {
    throw new Error("No completed demo assessment for screenshots");
  }
  await page.goto(`/assessments/${assessment.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Review progress")).toBeVisible();
  await capture(page, "assessment-review");
}

async function captureTemplateBuilder(page: import("@playwright/test").Page) {
  await signIn(page);
  const template = await prisma.template.findFirst({
    where: { name: { in: ["ISO 27001 Starter", "SOC 2 Starter"] } },
    orderBy: { name: "asc" },
    select: { id: true },
  });
  if (!template) {
    throw new Error("Starter template not found for screenshots");
  }
  await page.goto(`/templates/${template.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await capture(page, "template-builder");
}

async function captureAdminScreens(page: import("@playwright/test").Page) {
  await signIn(page);
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Admin", level: 1 }),
  ).toBeVisible();
  await capture(page, "admin-home");

  await page.goto("/admin/appearance");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await capture(page, "admin-appearance");

  await page.goto("/admin/storage");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await capture(page, "admin-storage");

  await page.goto("/admin/templates");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await capture(page, "admin-email-templates");

  await page.goto("/admin/scoring");
  await expect(
    page.getByRole("button", { name: "Save scoring" }),
  ).toBeVisible();
  await capture(page, "admin-scoring");
}

async function captureTrustCenter(page: import("@playwright/test").Page) {
  await signIn(page);
  await page.goto("/trust-center");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await capture(page, "trust-center-content");

  await page.goto("/trust-center?tab=settings");
  await expect(page.getByLabel("Enable the trust center")).toBeVisible();
  await capture(page, "trust-center-settings");
}

async function captureStyleGuide(page: import("@playwright/test").Page) {
  await page.goto("/style-guide");
  await expect(
    page.getByRole("heading", { level: 1, name: "Style guide" }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(SETTLE_TIMEOUT);
  await page.screenshot({ path: `${SCREENSHOT_DIR}/style-guide.png` });
}

test("capture dashboard screenshot", async ({ page }) => {
  await captureDashboard(page);
});

test("capture portfolio screenshot", async ({ page }) => {
  await capturePortfolio(page);
});

test("capture vendor detail screenshots", async ({ page }) => {
  await captureVendorTabs(page, "vendor-detail");
});

test("capture assessment review screenshot", async ({ page }) => {
  await captureAssessmentReview(page);
});

test("capture template builder screenshot", async ({ page }) => {
  await captureTemplateBuilder(page);
});

test("capture admin screenshots", async ({ page }) => {
  await captureAdminScreens(page);
});

test("capture trust center screenshots", async ({ page }) => {
  await captureTrustCenter(page);
});

test("capture style guide screenshot", async ({ page }) => {
  await captureStyleGuide(page);
});
