import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { listVendors } from "@/lib/db/vendors";

import { openFirstVendor, signInAsAdmin } from "./helpers";

test("exports all vendors from the lazy server action", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/vendors");

  await page.getByRole("button", { name: "Export CSV" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "All vendors" }).click();

  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("vendors-export.csv");

  const path = await download.path();
  if (!path) throw new Error("download path missing");
  const raw = await readFile(path, "utf8");
  expect(raw.startsWith("\uFEFF")).toBe(true);
  const csv = raw.replace(/^\uFEFF/, "");
  expect(csv.split("\n")[0]).toBe(
    "id,name,externalid,contactname,contactemail,tier,website,notes,servicedescription,datasensitivity,contractrenewaldate,contractvalue,geographicrisk,tags",
  );
  expect(csv).toContain("E2E Vendor");
});

test("exports the current filtered page from the URL", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/vendors?query=E2E");
  await expect(page.getByRole("heading", { name: "Vendors" })).toBeVisible();

  await page.getByRole("button", { name: "Export CSV" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Current page" }).click();

  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("vendors-export-page.csv");

  const path = await download.path();
  if (!path) throw new Error("download path missing");
  const raw = await readFile(path, "utf8");
  expect(raw.startsWith("\uFEFF")).toBe(true);
  const csv = raw.replace(/^\uFEFF/, "");
  expect(csv).toContain("E2E Vendor");

  const { totalCount, pageSize } = await listVendors({
    query: "E2E",
    pageSize: 10,
  });
  const dataLines = csv.trim().split("\n").slice(1);
  expect(dataLines).toHaveLength(Math.min(totalCount, pageSize));
});

test("vendor detail CSV export carries a UTF-8 BOM", async ({ page }) => {
  await signInAsAdmin(page);
  await openFirstVendor(page);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export CSV" }).click();
  const download = await downloadPromise;

  const path = await download.path();
  if (!path) throw new Error("download path missing");
  const raw = await readFile(path, "utf8");
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  expect(raw.startsWith("\uFEFF")).toBe(true);
  const csv = raw.replace(/^\uFEFF/, "");
  expect(csv.startsWith("Vendor:")).toBe(true);
});
