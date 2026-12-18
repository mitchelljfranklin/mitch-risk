import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";

import { signInAsAdmin } from "./helpers";

test("frameworks list opens the detail page and control search filters", async ({
  page,
}) => {
  const framework = await prisma.framework.findFirstOrThrow({
    orderBy: { name: "asc" },
    include: { _count: { select: { controls: true } } },
  });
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
  await frameworkLink.click();
  await page.waitForURL(`**/frameworks/${framework.id}`);

  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    framework.name,
  );
  if (framework.description) {
    await expect(
      page.getByText(framework.description, { exact: true }).first(),
    ).toBeVisible();
  }
  await expect(page.getByLabel("Search controls")).toBeVisible();
  await expect(
    page
      .getByText(`${framework._count.controls} controls`, { exact: true })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: new RegExp(firstControl.code) }).first(),
  ).toBeVisible();

  await page.getByLabel("Search controls").fill("zzzz-no-such-control");
  await expect(page).toHaveURL(/q=zzzz-no-such-control/);
  await expect(page.getByText("No matching controls")).toBeVisible();

  const clearSearch = page.getByRole("link", { name: "Clear search" });
  await expect(clearSearch).toHaveAttribute(
    "href",
    `/frameworks/${framework.id}`,
  );
  await clearSearch.click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(page.getByLabel("Search controls")).toHaveValue("");
  await expect(
    page.getByRole("link", { name: new RegExp(firstControl.code) }).first(),
  ).toBeVisible();
});
