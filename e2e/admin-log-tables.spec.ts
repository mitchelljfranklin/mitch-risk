import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";

import {
  expectDocumentAlive,
  markDocumentAlive,
  signInAsAdmin,
} from "./helpers";

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("admin log filters update without a document reload", async ({ page }) => {
  await signInAsAdmin(page);

  await page.goto("/admin/audit");
  await markDocumentAlive(page);

  await page.getByLabel("From", { exact: true }).fill("2020-01-01");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/fromDate=2020-01-01/);
  await expectDocumentAlive(page);

  await page.getByRole("combobox", { name: "Audit log page size" }).click();
  await page.getByRole("option", { name: "25", exact: true }).click();
  await expect(page).toHaveURL(/auditPageSize=25/);
  await expectDocumentAlive(page);

  await page.goto("/admin/email-tracking");
  await markDocumentAlive(page);

  await page.getByRole("combobox", { name: "Email log page size" }).click();
  await page.getByRole("option", { name: "25", exact: true }).click();
  await expect(page).toHaveURL(/emailLogPageSize=25/);
  await expectDocumentAlive(page);
});

test("email tracking shows delivery summary cards", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/email-tracking");

  await expect(page.getByText("Failed in 24h", { exact: true })).toBeVisible();
  await expect(page.getByText("Failed total", { exact: true })).toBeVisible();
  await expect(page.getByText("Recent delivery failures")).toBeVisible();
  await expect(page.getByText("All failed sends")).toBeVisible();
  await expect(page.getByText("All delivered sends")).toBeVisible();
});

test("admin log paging updates in place without a document reload", async ({
  page,
}) => {
  const timestamp = Date.now();
  const auditPrefix = `e2e-audit-paging-${timestamp}`;
  const emailPrefix = `e2e-email-paging-${timestamp}`;
  const now = Date.now();
  await prisma.auditLog.createMany({
    data: Array.from({ length: 12 }, (_, index) => ({
      action: "LOGIN",
      entityType: "User",
      entityId: `${auditPrefix}-${index}`,
      entityName: `${auditPrefix} ${index}`,
      createdAt: new Date(now - index * 1000),
    })),
  });
  await prisma.notificationLog.createMany({
    data: Array.from({ length: 12 }, (_, index) => ({
      type: "INVITE",
      sentTo: `${emailPrefix}-${index}@example.test`,
      subject: `Paging message ${index}`,
      status: "SENT",
      sentAt: new Date(now - index * 1000),
    })),
  });

  try {
    await signInAsAdmin(page);

    await page.goto("/admin/audit");
    await markDocumentAlive(page);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/auditPage=2/);
    await expectDocumentAlive(page);
    await expect(page.locator("p[aria-live='polite']").first()).toHaveText(
      /^Page 2 of/,
    );
    await expect(page).toHaveURL(/auditPage=2/);

    await page.getByRole("button", { name: "Previous" }).click();
    await expect(page).not.toHaveURL(/auditPage=2/);
    await expectDocumentAlive(page);

    await page.goto("/admin/audit?auditPage=2");
    await expect(page.locator("p[aria-live='polite']").first()).toHaveText(
      /^Page 2 of/,
    );
    await page.getByLabel("From", { exact: true }).fill("2020-01-01");
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(page).toHaveURL(/fromDate=2020-01-01/);
    await expect(page).not.toHaveURL(/auditPage=/);
    await expect(page.locator("p[aria-live='polite']").first()).toHaveText(
      /^Page 1 of/,
    );

    await page.goto(
      `/admin/email-tracking?recipient=${encodeURIComponent(emailPrefix)}`,
    );
    await markDocumentAlive(page);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/emailLogPage=2/);
    await expectDocumentAlive(page);
    await expect(page.getByText("Paging message 10")).toBeVisible();
    await expect(page).toHaveURL(/emailLogPage=2/);

    await page.getByRole("button", { name: "Previous" }).click();
    await expect(page).not.toHaveURL(/emailLogPage=2/);
    await expectDocumentAlive(page);
    await expect(page.getByText("Paging message 0")).toBeVisible();

    await page.goto(
      `/admin/email-tracking?recipient=${encodeURIComponent(emailPrefix)}&emailLogPage=2`,
    );
    await expect(page.getByText("Paging message 10")).toBeVisible();
    await page.getByLabel("Recipient", { exact: true }).fill(emailPrefix);
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(page).not.toHaveURL(/emailLogPage=2/);
    await expect(page.locator("#recipient")).toHaveValue(emailPrefix);
    await expect(page.getByText("Paging message 0")).toBeVisible();
  } finally {
    await prisma.auditLog.deleteMany({
      where: { entityId: { startsWith: auditPrefix } },
    });
    await prisma.notificationLog.deleteMany({
      where: { sentTo: { startsWith: emailPrefix } },
    });
  }
});

test("admin log tables hide lower-priority columns on mobile", async ({
  page,
}) => {
  const marker = `e2e-mobile-columns-${Date.now()}@example.test`;
  await prisma.notificationLog.create({
    data: {
      type: "INVITE",
      sentTo: marker,
      subject: "E2E mobile columns",
      status: "SENT",
    },
  });

  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAsAdmin(page);

    await page.goto("/admin/audit");
    await expect(
      page.getByRole("columnheader", { name: "Action" }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Details" }),
    ).toBeHidden();

    await page.goto("/admin/email-tracking");
    await expect(
      page.getByRole("columnheader", { name: "Status" }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Sent by" }),
    ).toBeHidden();
  } finally {
    await prisma.notificationLog.deleteMany({ where: { sentTo: marker } });
  }
});

test("a router refresh keeps the applied audit filter", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/audit");

  await page.getByLabel("From", { exact: true }).fill("2020-01-01");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/fromDate=2020-01-01/);
  await markDocumentAlive(page);

  await page.getByRole("button", { name: "E2E Admin" }).click();
  await page.getByRole("menuitem", { name: "Language" }).hover();
  await page.getByRole("menuitem", { name: "Español" }).click();

  await expect(page).toHaveURL(/fromDate=2020-01-01/);
  await expect(page.locator("#fromDate")).toHaveValue("2020-01-01");
  await expectDocumentAlive(page);
});

test("audit rows split entity, details and client and export the same values", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/admin/audit");

  await expect(
    page.getByRole("columnheader", { name: "Entity" }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Details" }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Client" }),
  ).toBeVisible();
  await expect(page.getByText(/^Provider:/).first()).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: "Current page" }).click();

  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("audit-page.csv");
  const path = await download.path();
  if (!path) throw new Error("download path missing");

  const raw = readFileSync(path, "utf8");
  expect(raw.startsWith("\uFEFF")).toBe(true);
  const csv = raw.replace(/^\uFEFF/, "");
  const [header, firstRow] = csv.split("\n");
  expect(header).toBe('"Date","User","Action","Entity","Details","Client"');
  expect(firstRow).toContain("Provider:");
});

test("all-results audit export uses the same columns", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/audit");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: "All results" }).click();

  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("audit-export.csv");
  const path = await download.path();
  if (!path) throw new Error("download path missing");

  const raw = readFileSync(path, "utf8");
  expect(raw.startsWith("\uFEFF")).toBe(true);
  const csv = raw.replace(/^\uFEFF/, "");
  expect(csv.split("\n")[0]).toBe(
    '"Date","User","Action","Entity","Details","Client"',
  );
  expect(csv).toContain("Provider:");
});

test("clearing admin log filters resets the controls", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/audit");

  await page.getByRole("combobox", { name: "Audit log page size" }).click();
  await page.getByRole("option", { name: "25", exact: true }).click();
  await expect(page).toHaveURL(/auditPageSize=25/);
  await page.getByLabel("From", { exact: true }).fill("2020-01-01");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/fromDate=2020-01-01/);
  await expect(page).toHaveURL(/auditPageSize=25/);
  await expect(page.locator("#auditPageSize")).toContainText("25");

  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page).toHaveURL(/\/admin\/audit$/);
  await expect(page.locator("#fromDate")).toHaveValue("");
  await expect(page.locator("#auditPageSize")).toContainText("10");

  await page.goto("/admin/email-tracking");
  await page
    .getByLabel("Recipient", { exact: true })
    .fill("nobody@example.com");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/recipient=nobody%40example.com/);

  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page).toHaveURL(/\/admin\/email-tracking$/);
  await expect(page.locator("#recipient")).toHaveValue("");
});

test("an overlong recipient filter is sanitised on the client and server", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/admin/email-tracking");

  const recipient = page.getByLabel("Recipient", { exact: true });
  await recipient.fill("x".repeat(201));
  await page.getByRole("button", { name: "Filter" }).click();

  await expect(page).toHaveURL(/\/admin\/email-tracking$/);
  await expect(recipient).toHaveValue("");
});

test("deep-linked page size survives an in-place filter", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/audit?auditPageSize=25");
  await page.getByLabel("From", { exact: true }).fill("2020-01-01");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/fromDate=2020-01-01/);
  await expect(page).toHaveURL(/auditPageSize=25/);

  await page.goto("/admin/email-tracking?emailLogPageSize=25");
  await page
    .getByLabel("Recipient", { exact: true })
    .fill("nobody@example.com");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/recipient=nobody%40example.com/);
  await expect(page).toHaveURL(/emailLogPageSize=25/);
});

test("unsupported page sizes in the URL fall back to the default", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto("/admin/audit?auditPageSize=37");
  await expect(page.locator("#auditPageSize")).toContainText("10");

  await page.goto("/admin/email-tracking?emailLogPageSize=37");
  await expect(page.locator("#emailLogPageSize")).toContainText("10");
});

test("invalid audit filters are normalised before rendering", async ({
  page,
}) => {
  await signInAsAdmin(page);
  const longAction = "x".repeat(101);
  await page.goto(
    `/admin/audit?fromDate=2026-02-31&toDate=not-a-date&action=${longAction}`,
  );
  await expect(page.locator("#fromDate")).toHaveValue("");
  await expect(page.locator("#toDate")).toHaveValue("");
  await expect(page.getByRole("link", { name: "Clear" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\/audit$/);
});

test("invalid email filters are normalised before rendering", async ({
  page,
}) => {
  await signInAsAdmin(page);
  await page.goto(
    "/admin/email-tracking?fromDate=2026-02-31&toDate=not-a-date&status=BOGUS&type=BOGUS",
  );
  await expect(page.locator("#fromDate")).toHaveValue("");
  await expect(page.locator("#toDate")).toHaveValue("");
  await expect(page.getByRole("link", { name: "Clear" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\/email-tracking$/);
});

test("an out-of-range audit page clamps to the last page", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/audit?auditPage=999");

  await expect(page.getByText("No audit entries found.")).toHaveCount(0);
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const summary = await page
    .locator("p[aria-live='polite']")
    .first()
    .innerText();
  expect(summary).toMatch(/^Page \d+ of \d+/);
  expect(summary).not.toContain("Page 999");
});
