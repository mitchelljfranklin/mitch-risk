import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { signInAsAdmin, waitForAppHydrated } from "./helpers";

type AppSettingSnapshot = {
  id: string;
  category: string;
  key: string;
  value: unknown;
  isSecret: boolean;
};

const MUTATED_CATEGORIES = ["storage", "files"];

async function snapshotCategories(): Promise<AppSettingSnapshot[]> {
  return prisma.appSetting.findMany({
    where: { category: { in: MUTATED_CATEGORIES } },
    select: {
      id: true,
      category: true,
      key: true,
      value: true,
      isSecret: true,
    },
  });
}

async function resetCategories(): Promise<void> {
  await prisma.appSetting.deleteMany({
    where: { category: { in: MUTATED_CATEGORIES } },
  });
}

async function restoreCategories(rows: AppSettingSnapshot[]): Promise<void> {
  await prisma.$transaction([
    prisma.appSetting.deleteMany({
      where: { category: { in: MUTATED_CATEGORIES } },
    }),
    prisma.appSetting.createMany({
      data: rows.map((row) => ({
        id: row.id,
        category: row.category,
        key: row.key,
        value: row.value as never,
        isSecret: row.isSecret,
      })),
    }),
  ]);
}

async function seedStorageTestResult(result: {
  ok: boolean;
  testedAt: string;
  provider: "local" | "s3" | "azure";
}): Promise<void> {
  await prisma.appSetting.upsert({
    where: { key: "storage.lastTest" },
    update: { category: "storage", value: result },
    create: {
      key: "storage.lastTest",
      category: "storage",
      value: result,
    },
  });
}

test.describe("admin storage", () => {
  test("shows provider cards, storage status rail, tickboxes and runs the connection probe", async ({
    page,
  }) => {
    const snapshot = await snapshotCategories();
    try {
      await resetCategories();
      await signInAsAdmin(page);
      await page.goto("/admin/storage");
      await waitForAppHydrated(page);

      await expect(
        page.getByRole("heading", { name: "Storage", level: 1 }),
      ).toBeVisible();
      await expect(page.getByText("Storage provider")).toBeVisible();
      await expect(
        page.getByRole("radio", { name: /Local disk/ }),
      ).toBeChecked();
      await expect(
        page.getByRole("radio", { name: /Amazon S3/ }),
      ).toBeVisible();
      await expect(
        page.getByRole("radio", { name: /Azure Blob/ }),
      ).toBeVisible();
      await expect(
        page.getByText(/Store files on the server's disk/),
      ).toBeVisible();
      await expect(
        page.getByText(
          "Changing provider? Files are not migrated automatically",
        ),
      ).toBeVisible();
      await expect(
        page.getByText(
          "Local files live under EVIDENCE_STORAGE_PATH on the mounted volume.",
        ),
      ).toBeVisible();

      const status = page
        .locator("aside")
        .filter({ hasText: "Storage status" });
      await expect(status.getByText("Current provider")).toBeVisible();
      await expect(
        status.getByText("Local disk", { exact: true }),
      ).toBeVisible();
      await expect(status.getByText("Not tested yet")).toBeVisible();
      await expect(status.getByText("Orphan sweep")).toBeVisible();
      await expect(
        status.getByText(
          /The scheduler deletes stored files older than one hour/,
        ),
      ).toBeVisible();

      await expect(
        page.getByRole("heading", { name: "Upload constraints" }),
      ).toBeVisible();
      await expect(page.getByRole("checkbox", { name: ".pdf" })).toBeChecked();
      await expect(
        page.getByRole("checkbox", { name: ".csv" }),
      ).not.toBeChecked();

      await page
        .getByRole("button", { name: "Test storage connection" })
        .click();
      await expect(
        page.getByText("Storage connection OK.").first(),
      ).toBeVisible({ timeout: 15000 });
      await expect(status.getByText("Passed", { exact: true })).toBeVisible();
      await expect(status.getByText("Not tested yet")).toHaveCount(0);

      const probes = await storage.list("mitch-risk/healthcheck/");
      expect(probes.filter((file) => file.key.includes("/probe-"))).toEqual([]);

      await page.reload();
      await waitForAppHydrated(page);
      await expect(
        page.locator("aside").getByText("Passed", { exact: true }),
      ).toBeVisible();
    } finally {
      await restoreCategories(snapshot);
    }
  });

  test("switching provider cards reveals matching fields and updates the status rail", async ({
    page,
  }) => {
    const snapshot = await snapshotCategories();
    try {
      await resetCategories();
      await signInAsAdmin(page);
      await page.goto("/admin/storage");
      await waitForAppHydrated(page);

      await page.getByRole("radio", { name: /Amazon S3/ }).check();
      await expect(page.getByLabel("Bucket", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Region", { exact: true })).toBeVisible();
      await expect(
        page.getByLabel("Access key ID", { exact: true }),
      ).toBeVisible();
      await expect(page.getByLabel("Secret access key")).toBeVisible();
      await expect(
        page.getByLabel("Container name", { exact: true }),
      ).toBeHidden();

      await page.getByLabel("Bucket", { exact: true }).fill("e2e-bucket");
      await page.getByLabel("Region", { exact: true }).fill("us-east-1");
      await page.getByLabel("Access key ID", { exact: true }).fill("AKIA-E2E");
      await page.getByLabel("Secret access key").fill("e2e-secret-value");
      await page.getByRole("button", { name: "Save storage settings" }).click();
      await expect(page.getByText("Storage settings saved.")).toBeVisible({
        timeout: 15000,
      });

      const status = page
        .locator("aside")
        .filter({ hasText: "Storage status" });
      await expect(
        status.getByText("Amazon S3", { exact: true }),
      ).toBeVisible();
      await expect(
        status.getByText(/Local files live under EVIDENCE_STORAGE_PATH/),
      ).toHaveCount(0);

      await page.reload();
      await waitForAppHydrated(page);
      await expect(
        page.locator("aside").getByText("Amazon S3", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("Configured").first()).toBeVisible();
    } finally {
      await restoreCategories(snapshot);
    }
  });

  test("shows a failed last test and hides results from another provider", async ({
    page,
  }) => {
    const snapshot = await snapshotCategories();
    try {
      await resetCategories();
      await seedStorageTestResult({
        ok: false,
        testedAt: "2026-12-31T10:00:00.000Z",
        provider: "local",
      });
      await signInAsAdmin(page);
      await page.goto("/admin/storage");
      await waitForAppHydrated(page);

      const status = page
        .locator("aside")
        .filter({ hasText: "Storage status" });
      await expect(status.getByText("Failed", { exact: true })).toBeVisible();
      await expect(status.getByText("Not tested yet")).toHaveCount(0);

      await seedStorageTestResult({
        ok: true,
        testedAt: "2026-12-31T10:00:00.000Z",
        provider: "s3",
      });
      await page.reload();
      await waitForAppHydrated(page);

      const reloadedStatus = page
        .locator("aside")
        .filter({ hasText: "Storage status" });
      await expect(reloadedStatus.getByText("Not tested yet")).toBeVisible();
      await expect(
        reloadedStatus.getByText("Passed", { exact: true }),
      ).toHaveCount(0);
    } finally {
      await restoreCategories(snapshot);
    }
  });

  test("upload constraints keep checkbox selection and save", async ({
    page,
  }) => {
    const snapshot = await snapshotCategories();
    try {
      await resetCategories();
      await signInAsAdmin(page);
      await page.goto("/admin/storage");
      await waitForAppHydrated(page);

      await expect(
        page.getByRole("heading", { name: "Upload constraints" }),
      ).toBeVisible();
      const csvCheckbox = page.getByRole("checkbox", { name: ".csv" });
      await expect(csvCheckbox).not.toBeChecked();
      await csvCheckbox.check();
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Upload constraints saved.")).toBeVisible({
        timeout: 15000,
      });

      await page.reload();
      await waitForAppHydrated(page);
      await expect(page.getByRole("checkbox", { name: ".csv" })).toBeChecked();
      await expect(page.getByRole("checkbox", { name: ".pdf" })).toBeChecked();
    } finally {
      await restoreCategories(snapshot);
    }
  });
});
