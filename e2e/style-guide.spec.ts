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
      page.getByText("Clarification requested", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Risk accepted", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Download PDF" }),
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
      page.getByRole("heading", { level: 2, name: "Example route error" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(
      page.getByText("Coverage freshness", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Attention note")).toBeVisible();
    await expect(page.getByText("Neutral note")).toBeVisible();
    await expect(page.getByText("No upcoming dates")).toBeVisible();
    await expect(page.getByText("No documents yet")).toBeVisible();
    await expect(page.getByText("Operational", { exact: true })).toBeVisible();
    await expect(page.getByText("Latest scored assessment")).toBeVisible();
    await expect(page.getByText("Overall score")).toBeVisible();
    await expect(page.getByText("Leading slot with no value")).toBeVisible();
    const emptyStatLabel = page.getByText("Unscored vendors", { exact: true });
    await expect(emptyStatLabel).toBeVisible();
    await expect(emptyStatLabel.locator("xpath=../..")).toContainText("—");
  });

  test("style guide samples and overlays are interactive", async ({ page }) => {
    await page.goto("/style-guide");

    await page.getByRole("button", { name: "Open editor sheet" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel("Vendor name")).toHaveValue("Acme Logistics");
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText("Changes saved").first()).toBeVisible();

    await page.getByRole("button", { name: "Row actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await expect(page.getByText("Edit selected").first()).toBeVisible();

    await page.getByRole("button", { name: "Delete item" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Item deleted").first()).toBeVisible();

    const vendorCombobox = page.getByRole("combobox", { name: "Vendor" });
    await vendorCombobox.click();
    await page.getByRole("option", { name: "Northwind" }).click();
    await expect(vendorCombobox).toContainText("Northwind");

    await page.getByRole("combobox", { name: "Tier" }).click();
    await page.getByRole("option", { name: "High" }).click();
    await expect(page.getByRole("combobox", { name: "Tier" })).toContainText(
      "High",
    );

    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText(/Retry clicked/)).toBeVisible();
  });

  test("style guide does not overflow at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/style-guide");

    await expect(
      page.getByRole("heading", { level: 1, name: "Style guide" }),
    ).toBeVisible();
    await expect(
      page.getByText("Coverage freshness", { exact: true }),
    ).toBeVisible();

    const pageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(pageOverflow).toBeLessThanOrEqual(1);
  });
});
