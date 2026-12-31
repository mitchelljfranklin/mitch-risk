import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import {
  getTrustCenterSettings,
  updateTrustCenterSettings,
} from "@/lib/settings";

import { signInAsAdmin, signInAsViewer } from "./helpers";

const BADGE_TITLE = "E2E TC Badge";
const SECTION_TITLE = "E2E TC Section";
const DOCUMENT_TITLE = "E2E TC Document";
const SUBPROCESSOR_NAME = "E2E TC Subprocessor";

const minimalPdf = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
  "utf8",
);

// Trust center content is global state; snapshot the settings category so
// the enable/disable cycles restore whatever the database had before.
type SettingRow = { key: string; value: unknown; isSecret: boolean };
let settingsBackup: SettingRow[] = [];

async function cleanupContent(): Promise<void> {
  const badges = await prisma.trustCenterBadge.findMany({
    where: { title: { startsWith: "E2E TC" } },
  });
  for (const badge of badges) {
    if (badge.imageKey) {
      await storage.delete(badge.imageKey).catch(() => {
        // file already gone
      });
    }
  }
  const documents = await prisma.trustCenterDocument.findMany({
    where: { title: { startsWith: "E2E TC" } },
  });
  for (const document of documents) {
    const attachments = await prisma.attachment.findMany({
      where: { entityType: "TrustCenterDocument", entityId: document.id },
    });
    for (const attachment of attachments) {
      await storage.delete(attachment.storageKey).catch(() => {
        // file already gone
      });
    }
  }
  await prisma.attachment.deleteMany({
    where: { entityType: "TrustCenterDocument" },
  });
  await prisma.trustCenterBadge.deleteMany({
    where: { title: { startsWith: "E2E TC" } },
  });
  await prisma.trustCenterDocument.deleteMany({
    where: { title: { startsWith: "E2E TC" } },
  });
  await prisma.trustCenterSection.deleteMany({
    where: { title: { startsWith: "E2E TC" } },
  });
  await prisma.trustCenterSubprocessor.deleteMany({
    where: { name: { startsWith: "E2E TC" } },
  });
}

test.beforeAll(async () => {
  await cleanupContent();
  const rows = await prisma.appSetting.findMany({
    where: { category: "trustcenter" },
    select: { key: true, value: true, isSecret: true },
  });
  settingsBackup = rows.map((row) => ({
    key: row.key,
    value: row.value,
    isSecret: row.isSecret,
  }));

  // Published document fixture (with stored file) for the public-page and
  // download journeys — created here rather than through the UI because the
  // file-bearing save action aborts on Node >= 23 (see test 1 comment).
  const document = await prisma.trustCenterDocument.create({
    data: { title: DOCUMENT_TITLE, category: "POLICY", published: true },
  });
  const storageKey = "attachment-e2e-trust-doc.pdf";
  await storage.save(storageKey, minimalPdf);
  await prisma.attachment.create({
    data: {
      entityType: "TrustCenterDocument",
      entityId: document.id,
      fileName: "policy.pdf",
      storageKey,
      mimeType: "application/pdf",
      sizeBytes: minimalPdf.length,
    },
  });
});

test.afterAll(async () => {
  await cleanupContent();
  await prisma.appSetting.deleteMany({ where: { category: "trustcenter" } });
  if (settingsBackup.length > 0) {
    await prisma.appSetting.createMany({
      data: settingsBackup.map((row) => ({
        key: row.key,
        value: row.value as never,
        isSecret: row.isSecret,
        category: "trustcenter",
      })),
    });
  }
  await prisma.$disconnect();
});

async function enableTrustCenter(): Promise<void> {
  const current = await getTrustCenterSettings();
  await updateTrustCenterSettings({ ...current, enabled: true });
}

async function waitForToastToClear(
  page: import("@playwright/test").Page,
  text: string,
): Promise<void> {
  await expect(page.getByText(text)).toBeVisible({ timeout: 15000 });
  await page.mouse.move(0, 0);
  await expect(page.getByText(text)).toHaveCount(0, { timeout: 8000 });
}

test.describe.serial("trust center journeys", () => {
  test("admin curates content through the manager", async ({ page }) => {
    test.slow();
    await signInAsAdmin(page);
    await page.goto("/trust-center");

    // Badge without image upload: the icon fallback renders on /trust. The
    // image-upload path (magic bytes, SVG refusal, rollback) is covered by
    // the integration suite — file-bearing Server Actions abort their
    // response streaming on Node >= 23 (Next 16 known issue), so this
    // journey stays JSON-only to avoid the environment bug.
    await page.getByRole("button", { name: "Add badge" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expect(page.locator("#badge-published")).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await expect(page.getByLabel("Issued date")).toBeVisible();
    await expect(page.getByLabel("Expiry date")).toBeVisible();
    await page.locator("#badge-title").fill(BADGE_TITLE);
    await page.locator("#badge-issuer").fill("E2E Issuer");
    await page.locator("#badge-issuedDate").fill("2026-01-15");
    await page.locator("#badge-expiresDate").fill("2027-01-15");
    await page.locator("#badge-published").click();
    await page.getByRole("button", { name: "Save badge" }).click();
    await waitForToastToClear(page, "Badge saved.");
    // The sheet auto-closes on success (editor effect closes on state.ok).

    await expect(page.getByText(BADGE_TITLE).first()).toBeVisible();
    await expect(page.getByText(/^Issued .+ · Expires /).first()).toBeVisible();

    // The document editor also defaults to draft; close it without uploading
    // because file-bearing Server Actions abort on Node >= 23.
    await page.getByRole("button", { name: "Add document" }).click();
    await expect(page.locator("#document-published")).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Cancel" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Document with PDF upload: created via fixture instead of the UI —
    // file-bearing Server Actions abort their response streaming on
    // Node >= 23 (Next 16 known issue). The upload validation, file
    // replacement and rollback are covered by the integration suite.

    // Subprocessor.
    await page.getByRole("button", { name: "Add subprocessor" }).click();
    await expect(page.locator("#subprocessor-published")).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await page.locator("#subprocessor-name").fill(SUBPROCESSOR_NAME);
    await page.locator("#subprocessor-purpose").fill("Cloud hosting");
    await page.locator("#subprocessor-published").click();
    await page.getByRole("button", { name: "Save subprocessor" }).click();
    await waitForToastToClear(page, "Subprocessor saved.");

    await expect(page.getByText(SUBPROCESSOR_NAME).first()).toBeVisible();

    // Section.
    await page.getByRole("button", { name: "Add section" }).click();
    await expect(page.locator("#section-published")).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await page.locator("#section-title").fill(SECTION_TITLE);
    await page
      .locator("#section-body")
      .fill("Our **security** commitment statement.");
    await page.locator("#section-published").click();
    await page.getByRole("button", { name: "Save section" }).click();
    await waitForToastToClear(page, "Section saved.");

    await expect(page.getByText(SECTION_TITLE).first()).toBeVisible();

    for (const heading of [
      "Compliance badges",
      "Security documents",
      "Subprocessors",
      "Custom sections",
    ]) {
      await expect(page.getByText(heading, { exact: true })).toHaveCount(2);
      const managerCard = page
        .locator("section")
        .filter({ has: page.getByRole("heading", { name: heading }) });
      await expect(
        managerCard.getByText(
          /Shown in this order on \/trust · \d+ of \d+ published/,
        ),
      ).toBeVisible();
      await expect(
        managerCard.locator("div.divide-y.rounded-lg"),
      ).toBeVisible();
    }
  });

  test("public page renders published content and documents download", async ({
    page,
  }) => {
    await enableTrustCenter();
    const response = await page.goto("/trust");
    if (response?.status() !== 200) {
      const body = await response?.text();
      throw new Error(
        `/trust returned ${response?.status()}: ${body?.slice(0, 300).replace(/\s+/g, " ")}`,
      );
    }

    const badgeCount = await prisma.trustCenterBadge.count({
      where: { title: BADGE_TITLE },
    });
    expect(badgeCount).toBe(1);

    await expect(page.getByText(BADGE_TITLE).first()).toBeVisible();
    await expect(page.getByText(/^Issued .+ · Expires /).first()).toBeVisible();
    await expect(page.getByText(SECTION_TITLE).first()).toBeVisible();
    await expect(page.getByText(SUBPROCESSOR_NAME).first()).toBeVisible();

    // Document download: the journey creates exactly one published document,
    // so the single Download link is its own row anchor.
    const downloadLink = page.getByRole("link", { name: "Download" });
    await expect(downloadLink).toBeVisible({ timeout: 15000 });
    const downloadHref = await downloadLink.getAttribute("href");
    if (!downloadHref) throw new Error("download link missing");
    const download = await page.request.get(
      new URL(downloadHref, page.url()).toString(),
    );
    expect(download.status()).toBe(200);
    expect(download.headers()["content-type"]).toBe("application/pdf");
  });

  test("public page switches language", async ({ page }) => {
    await enableTrustCenter();
    await page.goto("/trust");

    await page.getByRole("combobox").first().click();
    await page.getByRole("option", { name: "Español" }).click();

    await expect(
      page.getByText("Cumplimiento y certificaciones").first(),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Descargar" })).toBeVisible();

    await page.getByRole("combobox").first().click();
    await page.getByRole("option", { name: "English" }).click();

    await expect(
      page.getByText("Compliance & certifications").first(),
    ).toBeVisible();
  });

  test("disabling hides the public page and its files behind a 404", async ({
    page,
  }) => {
    const current = await getTrustCenterSettings();
    await updateTrustCenterSettings({ ...current, enabled: false });

    const response = await page.goto("/trust");
    expect(response?.status()).toBe(404);

    // Documents follow the same gate.
    const document = await prisma.trustCenterDocument.findFirstOrThrow({
      where: { title: DOCUMENT_TITLE },
    });
    const fileResponse = await page.request.get(
      `/api/trust/documents/${document.id}`,
    );
    expect(fileResponse.status()).toBe(404);

    // Re-enable for later tests / restore.
    await updateTrustCenterSettings({ ...current, enabled: true });
    const restored = await page.goto("/trust");
    expect(restored?.status()).toBe(200);
  });

  test("settings live in the unified workspace and legacy admin route redirects", async ({
    page,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/trust-center");
    await expect(page).toHaveURL(/\/trust-center\?tab=settings$/);
    await expect(
      page.getByRole("heading", { level: 1, name: /Trust Center/ }),
    ).toBeVisible();
    await expect(page.getByLabel("Enable the trust center")).toBeVisible();
    await expect(
      page.getByLabel("Public page loads / min (per IP)"),
    ).toBeVisible();
    await expect(
      page.getByLabel("Document downloads / min (per IP)"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Save trust center" }),
    ).toBeVisible();

    const before = await getTrustCenterSettings();
    const updatedEmail = `e2e-trust-settings-${Date.now()}@example.test`;
    try {
      const contactEmailInput = page.getByLabel("Contact email");
      const includeInInvitesCheckbox = page.getByLabel(
        "Link to the trust center in vendor invite emails",
      );
      const resetButton = page.getByRole("button", {
        name: "Reset changes",
      });
      await expect(page.getByText("All changes saved.")).toBeVisible();
      await expect(resetButton).toBeDisabled();

      await contactEmailInput.fill("draft-trust@example.test");
      await expect(page.getByText("You have unsaved changes.")).toBeVisible();
      await expect(resetButton).toBeEnabled();
      await resetButton.click();
      await expect(contactEmailInput).toHaveValue(before.contactEmail);
      await expect(page.getByText("All changes saved.")).toBeVisible();
      await expect(resetButton).toBeDisabled();

      const initialIncludeChecked = before.includeInInvites ? "true" : "false";
      await expect(includeInInvitesCheckbox).toHaveAttribute(
        "aria-checked",
        initialIncludeChecked,
      );
      await includeInInvitesCheckbox.click();
      await expect(page.getByText("You have unsaved changes.")).toBeVisible();
      await resetButton.click();
      await expect(includeInInvitesCheckbox).toHaveAttribute(
        "aria-checked",
        initialIncludeChecked,
      );
      await includeInInvitesCheckbox.click();

      const emailBox = await contactEmailInput.boundingBox();
      expect(emailBox).not.toBeNull();
      expect(emailBox?.width ?? 0).toBeGreaterThan(320);

      await contactEmailInput.fill(updatedEmail);
      await page.getByLabel("Public page loads / min (per IP)").fill("41");
      await page.getByLabel("Document downloads / min (per IP)").fill("42");
      await page.getByRole("button", { name: "Save trust center" }).click();
      await expect(page.getByText("Trust center settings saved.")).toBeVisible({
        timeout: 15000,
      });
      await expect(page.getByText("All changes saved.")).toBeVisible();
      await expect
        .poll(async () => (await getTrustCenterSettings()).contactEmail)
        .toBe(updatedEmail);
      const saved = await getTrustCenterSettings();
      expect(saved.pageLoadsPerMin).toBe(41);
      expect(saved.downloadsPerMin).toBe(42);
      expect(saved.includeInInvites).toBe(!before.includeInInvites);
      await page.reload();
      await expect(page.getByLabel("Contact email")).toHaveValue(updatedEmail);
      await expect(
        page.getByLabel("Public page loads / min (per IP)"),
      ).toHaveValue("41");
      await expect(page.getByText(/Last updated .+ by /).first()).toBeVisible();
    } finally {
      await updateTrustCenterSettings(before);
    }

    await page.getByRole("tab", { name: "Content" }).click();
    await expect(page).toHaveURL(/tab=content/);
    await expect(
      page.getByRole("heading", { name: "Compliance badges" }),
    ).toBeVisible();
    const tabList = page.locator('[data-slot="tabs-list"]').first();
    await expect(tabList).toHaveCSS("overflow-x", "auto");
    const contentHasScrollableAncestor = await page
      .locator('[data-slot="tabs-content"]')
      .first()
      .evaluate((element) => {
        let ancestor = element.parentElement;
        while (ancestor) {
          const overflowX = getComputedStyle(ancestor).overflowX;
          if (overflowX === "auto" || overflowX === "scroll") {
            return true;
          }
          ancestor = ancestor.parentElement;
        }
        return false;
      });
    expect(contentHasScrollableAncestor).toBe(false);
  });

  test("viewer role cannot reach the manager", async ({ page }) => {
    await signInAsViewer(page);

    // Sidebar hides the item entirely.
    await expect(page.getByRole("link", { name: "Trust center" })).toHaveCount(
      0,
    );

    // Direct navigation redirects to the dashboard.
    await page.goto("/trust-center");
    await page.waitForURL("**/dashboard");
    await expect(
      page.getByRole("heading", { name: "Vendor risk overview" }),
    ).toBeVisible();
  });

  test("manager deletes clean up through the UI", async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto("/trust-center");

    // Each journey item exists exactly once (test 1 creates one of each), so
    // the aria-labeled delete buttons resolve uniquely without row scoping.
    const deleteViaDialog = async (label: string, text: string) => {
      await page.getByRole("button", { name: `Delete ${label}` }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Delete" })
        .click();
      await expect(page.getByText(text)).toHaveCount(0, { timeout: 15000 });
    };

    // Badge delete via ConfirmDialog (form-wired submit).
    await deleteViaDialog(BADGE_TITLE, BADGE_TITLE);

    // Section delete.
    await deleteViaDialog(SECTION_TITLE, SECTION_TITLE);

    // Document delete via ConfirmDialog.
    await deleteViaDialog(DOCUMENT_TITLE, DOCUMENT_TITLE);

    // Subprocessor delete.
    await deleteViaDialog(SUBPROCESSOR_NAME, SUBPROCESSOR_NAME);

    // Storage verification for the deleted document's file: the attachment
    // was created by this spec, so its file must now be gone.
    const remaining = await prisma.attachment.findMany({
      where: { entityType: "TrustCenterDocument" },
    });
    for (const attachment of remaining) {
      await expect(storage.read(attachment.storageKey)).rejects.toThrow();
    }
  });
});
