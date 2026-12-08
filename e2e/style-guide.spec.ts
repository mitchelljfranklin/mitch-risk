import { expect, test } from "@playwright/test";

test.describe("shared composites", () => {
  test("style guide renders the shared composites", async ({ page }) => {
    await page.goto("/style-guide");

    await expect(
      page.getByRole("heading", { level: 1, name: "Style guide" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Section card" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Settings section" }),
    ).toBeVisible();

    const statLabel = page.getByText("Vendors tracked").first();
    await expect(statLabel).toBeVisible();
    await expect
      .poll(() =>
        statLabel.evaluate(
          (element) => getComputedStyle(element).textTransform,
        ),
      )
      .toBe("uppercase");

    await expect(page.locator("table")).toBeVisible();
    await expect(page.getByText("No vendors yet")).toBeVisible();
  });

  test("style guide does not overflow at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/style-guide");

    const pageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(pageOverflow).toBeLessThanOrEqual(1);
  });
});
