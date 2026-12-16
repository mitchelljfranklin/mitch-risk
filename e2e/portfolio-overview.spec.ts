import { expect, test } from "@playwright/test";

import { signInAsAdmin, signInAsViewer } from "./helpers";

test.describe("Portfolio overview", () => {
  test("admin sees portfolio analytics and the PDF action", async ({
    page,
  }) => {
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
    await expect(page.getByText("Assessment status")).toBeVisible();
    await expect(page.getByText("Highest-risk vendors")).toBeVisible();
    await expect(
      page.getByText("Certificates & contracts", { exact: true }),
    ).toBeVisible();
  });

  test("viewer can access portfolio overview in read-only mode", async ({
    page,
  }) => {
    await signInAsViewer(page);
    await page.goto("/reports/portfolio");

    await expect(
      page.getByRole("heading", { name: "Portfolio overview" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Download portfolio report as PDF" }),
    ).toBeVisible();
    await expect(
      page.getByText("Certificates & contracts", { exact: true }),
    ).toBeVisible();
  });
});
