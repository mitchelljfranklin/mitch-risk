import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { listVendors } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";

import { openFirstVendor, signInAsAdmin } from "./helpers";

test.afterAll(async () => {
  await prisma.$disconnect();
});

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
    "id,name,externalid,contactname,contactemail,owneremail,tier,website,notes,servicedescription,datasensitivity,contractrenewaldate,contractvalue,geographicrisk,tags",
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
  expect(csv).toContain("Inherent risk:,");
  expect(csv).toContain("Residual band:,");
  expect(csv).toContain("Framework Coverage\n");
  expect(csv).toContain("Findings\n");
});

test("vendor detail CSV export includes risk profile, findings, framework coverage, and responsibilities", async ({
  page,
}) => {
  const dueDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
  const expiresDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const now = new Date();
  const vendor = await prisma.vendor.create({
    data: {
      name: `E2E Export Vendor ${Date.now()}`,
      contactName: "Export Contact",
      contactEmail: "e2e-export@example.test",
      tier: "HIGH",
      dataSensitivity: "CONFIDENTIAL",
      overallScore: 0.8,
      lastAssessedAt: now,
      certifications: {
        create: {
          name: "SOC 2 Type II",
          issuer: "E2E Auditor",
          expiresDate,
        },
      },
      responsibilityActions: {
        create: {
          controlCode: "CC6.1",
          controlTitle: "Logical access",
          frameworkName: "SOC 2",
          status: "COMPLETED",
        },
      },
      assessments: {
        create: [
          {
            title: "E2E Export Assessment",
            status: "COMPLETED",
            score: 0.8,
            submittedAt: now,
            completedAt: now,
            findings: {
              create: {
                severity: "CRITICAL",
                status: "OPEN",
                title: "MFA not enforced",
                description: "E2E export finding",
                controlCodes: ["CC1.1"],
              },
            },
          },
          {
            title: "E2E Export Refresh",
            status: "SENT",
            dueDate,
          },
        ],
      },
    },
    select: { id: true },
  });

  try {
    await signInAsAdmin(page);
    await page.goto(`/vendors/${vendor.id}`);

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Export CSV" }).click();
    const download = await downloadPromise;
    const path = await download.path();
    if (!path) throw new Error("download path missing");
    const csv = (await readFile(path, "utf8")).replace(/^\uFEFF/, "");

    expect(csv).toContain('Tier:,"High"');
    expect(csv).toContain('Inherent risk:,"High (75%)"');
    expect(csv).toContain('Residual band:,"Amber"');
    expect(csv).toContain(
      `Next review:,"${dueDate.toISOString().slice(0, 10)}"`,
    );
    expect(csv).toContain('Open findings:,"1 (1 critical, 0 high)"');
    expect(csv).toContain("Responsibility Compliance:,100% (1/1)");
    expect(csv).toContain("Framework Coverage\n");
    expect(csv).toContain("Findings\n");
    expect(csv).toContain(
      '"E2E Export Assessment","MFA not enforced","Critical","Open","CC1.1"',
    );
    expect(csv).toContain('"SOC 2 Type II","E2E Auditor"');
    expect(csv).toContain('"CC6.1","Logical access","SOC 2","Completed"');
  } finally {
    await prisma.vendor.deleteMany({ where: { id: vendor.id } });
  }
});
