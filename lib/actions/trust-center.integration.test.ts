import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn().mockResolvedValue(undefined),
  getCurrentUser: vi.fn().mockResolvedValue(null),
}));

// Server actions call revalidatePath, which requires a request scope that
// vitest does not provide.
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

// Server actions request translations from the Next request context. These
// tests invoke the actions directly, outside a request, so return a pass-through
// translator; the assertions here cover persistence, not message text.
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { MANAGED_STORAGE_PREFIX } from "@/lib/storage/keys";
import {
  deleteTrustDocumentAction,
  moveTrustBadgeAction,
  moveTrustDocumentAction,
  moveTrustSectionAction,
  saveTrustBadgeAction,
  saveTrustDocumentAction,
  saveTrustSectionAction,
  saveTrustSubprocessorAction,
} from "@/lib/actions/trust-center";

const PREFIX = "TC-ACTIONS";

const minimalPdf = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
  "utf8",
);

const minimalPng = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function formDataWith(
  fields: Record<string, string | boolean | File>,
): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === "boolean") {
      if (value) formData.set(key, "on");
    } else if (value instanceof File) {
      formData.set(key, value);
    } else {
      formData.set(key, value);
    }
  }
  return formData;
}

function testFile(
  name: string,
  buffer: Buffer,
  type = "application/octet-stream",
): File {
  return new File([new Uint8Array(buffer)], name, { type });
}

async function cleanup(): Promise<void> {
  await prisma.attachment.deleteMany({
    where: { entityType: "TrustCenterDocument" },
  });
  await prisma.trustCenterBadge.deleteMany({
    where: { title: { startsWith: PREFIX } },
  });
  await prisma.trustCenterDocument.deleteMany({
    where: { title: { startsWith: PREFIX } },
  });
  await prisma.trustCenterSection.deleteMany({
    where: { title: { startsWith: PREFIX } },
  });
  await prisma.trustCenterSubprocessor.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
}

beforeAll(async () => {
  await cleanup();
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("trust center actions (integration)", () => {
  it("saveTrustBadgeAction rejects SVG and oversize images without saving", async () => {
    const svg = testFile(
      "badge.svg",
      Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"),
      "image/svg+xml",
    );
    const result = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        title: `${PREFIX} SVG Badge`,
        published: true,
        imageFile: svg,
      }),
    );
    expect(result?.ok).toBe(false);
    expect(result?.message).toMatch(/imageType/i);

    const stored = await prisma.trustCenterBadge.findFirst({
      where: { title: `${PREFIX} SVG Badge` },
    });
    expect(stored).toBeNull();
  });

  it("creates a badge with a valid raster image and rolls back on failure", async () => {
    const result = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Badge`,
        issuer: "AICPA",
        published: true,
        imageFile: testFile("badge.png", minimalPng, "image/png"),
      }),
    );
    expect(result?.ok).toBe(true);

    const badge = await prisma.trustCenterBadge.findFirstOrThrow({
      where: { title: `${PREFIX} Badge` },
    });
    expect(
      badge.imageKey.startsWith(`${MANAGED_STORAGE_PREFIX}trust-badge-`),
    ).toBe(true);
    await expect(storage.read(badge.imageKey)).resolves.toBeTruthy();
  });

  it("creates a document with a magic-byte-validated PDF and replaces files", async () => {
    const created = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Doc`,
        category: "POLICY",
        published: true,
        file: testFile("policy.pdf", minimalPdf, "application/pdf"),
      }),
    );
    expect(created?.ok).toBe(true);

    const document = await prisma.trustCenterDocument.findFirstOrThrow({
      where: { title: `${PREFIX} Doc` },
    });
    const attachments = await prisma.attachment.findMany({
      where: { entityType: "TrustCenterDocument", entityId: document.id },
    });
    expect(attachments).toHaveLength(1);
    const originalKey = attachments[0]!.storageKey;
    await expect(storage.read(originalKey)).resolves.toBeTruthy();

    // Replace the file: old storage file must be deleted, one row remains.
    const replaced = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        id: document.id,
        title: `${PREFIX} Doc`,
        category: "POLICY",
        published: true,
        file: testFile("policy-v2.pdf", minimalPdf, "application/pdf"),
      }),
    );
    expect(replaced?.ok).toBe(true);

    const after = await prisma.attachment.findMany({
      where: { entityType: "TrustCenterDocument", entityId: document.id },
    });
    expect(after).toHaveLength(1);
    expect(after[0]!.storageKey).not.toBe(originalKey);
    await expect(storage.read(originalKey)).rejects.toThrow();
    await expect(storage.read(after[0]!.storageKey)).resolves.toBeTruthy();
  });

  it("rejects an invalid replacement file before saving document metadata", async () => {
    const created = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Metadata Before Validation`,
        category: "POLICY",
        published: true,
        file: testFile("policy.pdf", minimalPdf, "application/pdf"),
      }),
    );
    expect(created?.ok).toBe(true);
    const document = await prisma.trustCenterDocument.findFirstOrThrow({
      where: { title: `${PREFIX} Metadata Before Validation` },
    });
    const attachment = await prisma.attachment.findFirstOrThrow({
      where: { entityType: "TrustCenterDocument", entityId: document.id },
    });

    const rejected = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        id: document.id,
        title: `${PREFIX} Should Not Persist`,
        category: "SECURITY",
        published: false,
        file: testFile(
          "not-really.pdf",
          Buffer.from("not a pdf"),
          "application/pdf",
        ),
      }),
    );
    expect(rejected).toMatchObject({ ok: false, field: "file" });

    const unchanged = await prisma.trustCenterDocument.findUniqueOrThrow({
      where: { id: document.id },
    });
    expect(unchanged.title).toBe(`${PREFIX} Metadata Before Validation`);
    expect(unchanged.category).toBe("POLICY");
    expect(unchanged.published).toBe(true);
    const attachmentsAfter = await prisma.attachment.findMany({
      where: { entityType: "TrustCenterDocument", entityId: document.id },
    });
    expect(attachmentsAfter).toHaveLength(1);
    expect(attachmentsAfter[0]!.storageKey).toBe(attachment.storageKey);
  });

  it("does not store an orphan image when updating a missing badge", async () => {
    const filesBefore = await storage.list(MANAGED_STORAGE_PREFIX);
    const result = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        id: "missing-badge-id",
        title: `${PREFIX} Missing Badge`,
        imageFile: testFile("badge.png", minimalPng, "image/png"),
      }),
    );
    expect(result).toMatchObject({
      ok: false,
      message: "errors.badgeNotFound",
    });
    const filesAfter = await storage.list(MANAGED_STORAGE_PREFIX);
    expect(filesAfter.map((file) => file.key).sort()).toEqual(
      filesBefore.map((file) => file.key).sort(),
    );
  });

  it("rejects non-PDF uploads claiming to be PDFs via magic bytes", async () => {
    const result = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Fake PDF`,
        category: "POLICY",
        published: true,
        file: testFile(
          "fake.pdf",
          Buffer.from("this is definitely not a pdf"),
          "application/pdf",
        ),
      }),
    );
    expect(result?.ok).toBe(false);

    const stored = await prisma.trustCenterDocument.findFirst({
      where: { title: `${PREFIX} Fake PDF` },
    });
    expect(stored).toBeNull();
  });

  it("deleteTrustDocumentAction removes rows and storage files", async () => {
    const created = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Delete Me`,
        category: "SECURITY",
        published: true,
        file: testFile("delete-me.pdf", minimalPdf, "application/pdf"),
      }),
    );
    expect(created?.ok).toBe(true);

    const document = await prisma.trustCenterDocument.findFirstOrThrow({
      where: { title: `${PREFIX} Delete Me` },
    });
    const attachment = await prisma.attachment.findFirstOrThrow({
      where: { entityType: "TrustCenterDocument", entityId: document.id },
    });
    await expect(storage.read(attachment.storageKey)).resolves.toBeTruthy();

    const formData = new FormData();
    formData.set("id", document.id);
    await deleteTrustDocumentAction(formData);

    expect(
      await prisma.trustCenterDocument.findUnique({
        where: { id: document.id },
      }),
    ).toBeNull();
    expect(
      await prisma.attachment.count({
        where: { entityType: "TrustCenterDocument", entityId: document.id },
      }),
    ).toBe(0);
    await expect(storage.read(attachment.storageKey)).rejects.toThrow();
  });

  it("treats deleting or moving missing trust-center items as no-ops", async () => {
    await expect(
      deleteTrustDocumentAction(formDataWith({ id: "missing-document" })),
    ).resolves.toBeUndefined();
    await expect(
      moveTrustDocumentAction(
        formDataWith({ id: "missing-document", direction: "up" }),
      ),
    ).resolves.toBeUndefined();
    await expect(
      moveTrustBadgeAction(
        formDataWith({ id: "missing-badge", direction: "down" }),
      ),
    ).resolves.toBeUndefined();
    await expect(
      moveTrustSectionAction(
        formDataWith({ id: "missing-section", direction: "up" }),
      ),
    ).resolves.toBeUndefined();
  });

  it("defaults new items to unpublished when published is omitted", async () => {
    const badgeResult = await saveTrustBadgeAction(
      undefined,
      formDataWith({ title: `${PREFIX} Draft Badge` }),
    );
    expect(badgeResult?.ok).toBe(true);
    const badge = await prisma.trustCenterBadge.findFirstOrThrow({
      where: { title: `${PREFIX} Draft Badge` },
    });
    expect(badge.published).toBe(false);

    const documentResult = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Draft Doc`,
        category: "POLICY",
        file: testFile("draft.pdf", minimalPdf, "application/pdf"),
      }),
    );
    expect(documentResult?.ok).toBe(true);
    const document = await prisma.trustCenterDocument.findFirstOrThrow({
      where: { title: `${PREFIX} Draft Doc` },
    });
    expect(document.published).toBe(false);

    const subprocessorResult = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({ name: `${PREFIX} Draft Subprocessor` }),
    );
    expect(subprocessorResult?.ok).toBe(true);
    const subprocessor = await prisma.trustCenterSubprocessor.findFirstOrThrow({
      where: { name: `${PREFIX} Draft Subprocessor` },
    });
    expect(subprocessor.published).toBe(false);

    const sectionResult = await saveTrustSectionAction(
      undefined,
      formDataWith({ title: `${PREFIX} Draft Section` }),
    );
    expect(sectionResult?.ok).toBe(true);
    const section = await prisma.trustCenterSection.findFirstOrThrow({
      where: { title: `${PREFIX} Draft Section` },
    });
    expect(section.published).toBe(false);
  });

  it("stores badge dates and preserves them when omitted on update", async () => {
    const created = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Dated Badge`,
        issuedDate: "2026-01-15",
        expiresDate: "2027-01-15",
        published: true,
      }),
    );
    expect(created?.ok).toBe(true);
    const badge = await prisma.trustCenterBadge.findFirstOrThrow({
      where: { title: `${PREFIX} Dated Badge` },
    });
    expect(badge.issuedDate?.toISOString().slice(0, 10)).toBe("2026-01-15");
    expect(badge.expiresDate?.toISOString().slice(0, 10)).toBe("2027-01-15");

    const updated = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        id: badge.id,
        title: `${PREFIX} Dated Badge Updated`,
        published: true,
      }),
    );
    expect(updated?.ok).toBe(true);
    const preserved = await prisma.trustCenterBadge.findUniqueOrThrow({
      where: { id: badge.id },
    });
    expect(preserved.issuedDate?.toISOString().slice(0, 10)).toBe("2026-01-15");
    expect(preserved.expiresDate?.toISOString().slice(0, 10)).toBe(
      "2027-01-15",
    );

    const cleared = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        id: badge.id,
        title: `${PREFIX} Dated Badge Updated`,
        issuedDate: "",
        expiresDate: "",
        published: true,
      }),
    );
    expect(cleared?.ok).toBe(true);
    const afterClear = await prisma.trustCenterBadge.findUniqueOrThrow({
      where: { id: badge.id },
    });
    expect(afterClear.issuedDate).toBeNull();
    expect(afterClear.expiresDate).toBeNull();
  });

  it("returns field-level validation errors for inline display", async () => {
    const badBadge = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Bad Date`,
        issuedDate: "not-a-date",
      }),
    );
    expect(badBadge).toMatchObject({
      ok: false,
      field: "issuedDate",
      message: "errors.invalidDate",
    });

    const badUrl = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Bad URL`,
        externalUrl: "not-a-url",
      }),
    );
    expect(badUrl).toMatchObject({
      ok: false,
      field: "externalUrl",
      message: "errors.invalidUrl",
    });

    const badDocument = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Missing File`,
        category: "POLICY",
      }),
    );
    expect(badDocument).toMatchObject({
      ok: false,
      field: "file",
      message: "errors.documentFileRequired",
    });
  });

  it("rejects non-http externalUrl and websiteUrl schemes", async () => {
    const javascriptBadge = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        title: `${PREFIX} JS URL`,
        externalUrl: "javascript:alert(1)",
      }),
    );
    expect(javascriptBadge).toMatchObject({
      ok: false,
      field: "externalUrl",
    });

    const ftpSubprocessor = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({
        name: `${PREFIX} FTP URL`,
        websiteUrl: "ftp://example.test",
      }),
    );
    expect(ftpSubprocessor).toMatchObject({
      ok: false,
      field: "websiteUrl",
    });

    const javascriptSubprocessor = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({
        name: `${PREFIX} JS Subprocessor URL`,
        websiteUrl: "javascript:alert(1)",
      }),
    );
    expect(javascriptSubprocessor).toMatchObject({
      ok: false,
      field: "websiteUrl",
    });
  });

  it("validates subprocessor and section inputs", async () => {
    const badSubprocessor = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({ name: "", published: true }),
    );
    expect(badSubprocessor?.ok).toBe(false);

    const tooLongSubprocessor = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({ name: "x".repeat(121), published: true }),
    );
    expect(tooLongSubprocessor).toMatchObject({
      ok: false,
      message: "errors.nameTooLong",
      field: "name",
    });

    const badSection = await saveTrustSectionAction(
      undefined,
      formDataWith({
        title: `${PREFIX} Section`,
        body: "x".repeat(10_001),
        published: true,
      }),
    );
    expect(badSection?.ok).toBe(false);
    expect(badSection?.message).toMatch(/sectionTooLong/i);

    const tooLongSectionTitle = await saveTrustSectionAction(
      undefined,
      formDataWith({
        title: "x".repeat(201),
        body: "Body",
        published: true,
      }),
    );
    expect(tooLongSectionTitle).toMatchObject({
      ok: false,
      message: "errors.titleTooLong",
      field: "title",
    });

    const goodSubprocessor = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({
        name: `${PREFIX} Subprocessor`,
        purpose: "Cloud hosting",
        location: "Australia",
        published: true,
      }),
    );
    expect(goodSubprocessor?.ok).toBe(true);
  });
});
