import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";

import { signInAsAdmin } from "./helpers";

test("frameworks list opens the detail page and control search filters", async ({
  page,
}) => {
  const framework = await prisma.framework.findFirstOrThrow({
    where: { controls: { some: {} }, description: { not: "" } },
    orderBy: { name: "asc" },
    include: { _count: { select: { controls: true } } },
  });
  if (!framework.description) {
    throw new Error("The seeded framework has no description.");
  }
  const firstControl = await prisma.control.findFirstOrThrow({
    where: { frameworkId: framework.id },
    orderBy: { order: "asc" },
    select: { code: true },
  });

  await signInAsAdmin(page);
  await page.goto("/frameworks");

  await expect(
    page.getByRole("heading", { level: 1, name: "Frameworks" }),
  ).toBeVisible();
  const frameworkLink = page.getByRole("link", {
    name: framework.name,
    exact: true,
  });
  await expect(frameworkLink).toHaveAttribute(
    "href",
    `/frameworks/${framework.id}`,
  );
  await expect(page.getByText(`v${framework.version}`).first()).toBeVisible();

  const deleteForm = page.locator(`#delete-framework-${framework.id}`);
  await deleteForm.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect(page).toHaveURL(/\/frameworks$/);

  const description = page.getByText(framework.description, { exact: true });
  await expect(description).toBeVisible();
  const descriptionBox = await description.boundingBox();
  if (!descriptionBox) throw new Error("framework description box missing");
  await page.mouse.click(
    descriptionBox.x + descriptionBox.width / 2,
    descriptionBox.y + descriptionBox.height / 2,
  );
  await page.waitForURL(`**/frameworks/${framework.id}`);

  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    framework.name,
  );
  await expect(
    page.getByText(framework.description, { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByLabel("Search controls")).toBeVisible();
  await expect(
    page
      .getByText(`${framework._count.controls} controls`, { exact: true })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: new RegExp(firstControl.code) }).first(),
  ).toBeVisible();

  let delayedFirstQuery = false;
  let markDelayedRequestStarted = () => {};
  const delayedRequestStarted = new Promise<void>((resolve) => {
    markDelayedRequestStarted = resolve;
  });
  await page.route(`**/frameworks/${framework.id}?*`, async (route) => {
    const requestUrl = new URL(route.request().url());
    if (!delayedFirstQuery && requestUrl.searchParams.get("q") === "a-race") {
      delayedFirstQuery = true;
      markDelayedRequestStarted();
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    await route.continue();
  });
  const search = page.getByLabel("Search controls");
  await search.fill("a-race");
  await delayedRequestStarted;
  await search.pressSequentially("b");
  await expect(page).toHaveURL(/q=a-raceb/);
  await expect(search).toHaveValue("a-raceb");

  await search.fill("zzzz-no-such-control");
  await expect(page).toHaveURL(/q=zzzz-no-such-control/);
  await expect(page.getByText("No matching controls")).toBeVisible();
  await search.press("Enter");
  await expect(page).toHaveURL(/q=zzzz-no-such-control/);
  await expect(search).toHaveValue("zzzz-no-such-control");

  await page.getByRole("button", { name: "Delete framework" }).click();
  const deleteDialog = page.getByRole("alertdialog");
  await expect(deleteDialog).toContainText(
    `${framework._count.controls} controls`,
  );
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(deleteDialog).toBeHidden();

  const clearSearch = page.getByRole("link", { name: "Clear search" });
  await expect(clearSearch).toHaveAttribute(
    "href",
    `/frameworks/${framework.id}`,
  );
  await clearSearch.click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(search).toHaveValue("");
  await expect(
    page.getByRole("link", { name: new RegExp(firstControl.code) }).first(),
  ).toBeVisible();
});

test("a framework without controls shows the empty state for blank and whitespace queries", async ({
  page,
}) => {
  const framework = await prisma.framework.create({
    data: {
      name: `E2E Empty Framework ${Date.now()}`,
      version: "1.0",
      description: "Framework with no controls.",
    },
    select: { id: true },
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/frameworks/${framework.id}`);

    await expect(page.getByText("No controls", { exact: true })).toBeVisible();
    await expect(
      page.getByText("This framework has no controls yet."),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Clear search" })).toHaveCount(
      0,
    );

    await page.goto(`/frameworks/${framework.id}?q=%20`);
    await expect(page.getByText("No controls", { exact: true })).toBeVisible();
    await expect(page.getByText("No matching controls")).toHaveCount(0);
  } finally {
    await prisma.framework.delete({ where: { id: framework.id } });
  }
});
