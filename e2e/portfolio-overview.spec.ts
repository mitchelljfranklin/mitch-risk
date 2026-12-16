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
      await expect(page.getByText(/Needs attention/)).toBeVisible();
      await expect(
        page.getByRole("link", { name: /failed email/i }),
      ).toBeVisible();
      await expect(page.getByText("Portfolio health")).toBeVisible();
      await expect(page.getByText("Assessment status")).toBeVisible();
      await expect(page.getByText("Highest-risk vendors")).toBeVisible();
      await expect(
        page.getByText("Certificates & contracts", { exact: true }),
      ).toBeVisible();
    } finally {
      await prisma.notificationLog.deleteMany({ where: { id: failedLog.id } });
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
      await expect(page.getByText(/Needs attention/)).toBeVisible();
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
});
