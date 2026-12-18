import { expect, test } from "@playwright/test";

test.describe("shared composites", () => {
  test("style guide renders the shared composites", async ({ page }) => {
    await page.goto("/style-guide");

    await expect(
      page.getByRole("heading", { level: 1, name: "Style guide" }),
    ).toBeVisible();

    for (const heading of [
      "Foundations",
      "Components",
      "Patterns",
      "Accessibility & RTL",
      "Content & status",
    ]) {
      await expect(
        page.getByRole("heading", { level: 2, name: heading }),
      ).toBeVisible();
    }

    await expect(
      page.getByRole("heading", { level: 2, name: "Section card" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Settings section" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Data table" }),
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

    await expect(page.getByText("Status vocabulary")).toBeVisible();
    await expect(
      page.getByText("Awaiting vendor", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText("The palette is fixed.")).toBeVisible();
    await expect(page.getByText(/RAG is data-only/)).toBeVisible();
    await expect(
      page.getByText("Workflow progress", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Score and compliance bars", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Clarification", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Open editor sheet" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Delete item" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Compare" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Filter" }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "New assessment" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Save changes" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Show success toast" }).click();
    await expect(page.getByText("Changes saved").first()).toBeVisible();
    await page.getByRole("button", { name: "Show error toast" }).click();
    await expect(page.getByText("Something went wrong").first()).toBeVisible();
    await expect(page.locator("table").first()).toBeVisible();
    await expect(page.getByText("TableFrame", { exact: true })).toBeVisible();
    await expect(page.getByText("Example row")).toBeVisible();
    await expect(page.getByText("No vendors yet")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add vendor", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("We only use this address for account notices."),
    ).toBeVisible();
    await expect(
      page.getByText("Use InfoCallout for definitions"),
    ).toBeVisible();
    await expect(page.getByText("Links and markdown")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Jump to foundations" }),
    ).toBeVisible();
    await expect(page.getByText("primary-text", { exact: true })).toBeVisible();
    await expect(page.getByText("Archived", { exact: true })).toBeVisible();
    await expect(page.getByText("Pagination", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Showing 1–10 of 24 assessments"),
    ).toBeVisible();
    await expect(page.getByText("Loading and error states")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Example route error" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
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
