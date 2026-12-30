import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const authState = vi.hoisted(() => ({
  session: null as null | {
    user: { id: string; roleId: string; permissions: string[] };
  },
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn().mockResolvedValue(undefined),
  getCurrentUser: vi.fn().mockResolvedValue(null),
  auth: vi.fn(async () => authState.session),
}));

// Server-rendered page + route handlers call revalidatePath nowhere here,
// but the settings accessors use React cache() which is a passthrough
// outside RSC — no mock needed.
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import {
  getTrustCenterSettings,
  updateTrustCenterSettings,
} from "@/lib/settings";
import { rateLimit, resetRateLimitStore } from "@/lib/rate-limit";
import {
  TRUST_BADGE_IMAGE_RATE_NAMESPACE,
  TRUST_IMAGE_PREVIEW_RATE_LIMIT_PER_MIN,
  TRUST_IMAGE_PREVIEW_RATE_NAMESPACE,
  TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
  TRUST_SUBPROCESSOR_IMAGE_RATE_NAMESPACE,
} from "@/lib/trust-center-rate-limits";
import { PERMISSIONS } from "@/lib/permissions";
import { GET as downloadDocument } from "@/app/api/trust/documents/[id]/route";
import { GET as badgeImage } from "@/app/api/trust/badges/[id]/image/route";
import { GET as subprocessorImage } from "@/app/api/trust/subprocessors/[id]/image/route";

const minimalPdf = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
  "utf8",
);

const minimalPng = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const PREFIX = "TC-ROUTES";
const STORAGE_PREFIX = toManagedStorageKey("trust-routes-test/");
const settingsBackup: { key: string; value: unknown; isSecret: boolean }[] = [];

async function routeParams(
  handler: (
    request: Request,
    ctx: { params: Promise<{ id: string }> },
  ) => Promise<Response>,
  id: string,
): Promise<Response> {
  return handler(new Request(`http://localhost:3000/api/trust/x/${id}`), {
    params: Promise.resolve({ id }),
  });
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
  await prisma.trustCenterSubprocessor.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
  const storedFiles = await storage.list(STORAGE_PREFIX);
  for (const file of storedFiles) {
    await storage.delete(file.key).catch(() => undefined);
  }
}

beforeEach(() => {
  authState.session = null;
});

beforeAll(async () => {
  await cleanup();
  // Snapshot the trustcenter settings the disabled-state test flips.
  const rows = await prisma.appSetting.findMany({
    where: { category: "trustcenter" },
    select: { key: true, value: true, isSecret: true },
  });
  settingsBackup.push(
    ...rows.map((row) => ({
      key: row.key,
      value: row.value,
      isSecret: row.isSecret,
    })),
  );

  // Enabled baseline for the main tests.
  const current = await getTrustCenterSettings();
  await updateTrustCenterSettings({ ...current, enabled: true });

  // Published document with a stored file.
  const publishedDoc = await prisma.trustCenterDocument.create({
    data: { title: `${PREFIX} published`, category: "POLICY", published: true },
  });
  const publishedKey = `${STORAGE_PREFIX}published.pdf`;
  await storage.save(publishedKey, minimalPdf);
  await prisma.attachment.create({
    data: {
      entityType: "TrustCenterDocument",
      entityId: publishedDoc.id,
      fileName: "published.pdf",
      storageKey: publishedKey,
      mimeType: "application/pdf",
      sizeBytes: minimalPdf.length,
    },
  });

  // Unpublished document (draft) with a stored file.
  const draftDoc = await prisma.trustCenterDocument.create({
    data: { title: `${PREFIX} draft`, category: "POLICY", published: false },
  });
  const draftKey = `${STORAGE_PREFIX}draft.pdf`;
  await storage.save(draftKey, minimalPdf);
  await prisma.attachment.create({
    data: {
      entityType: "TrustCenterDocument",
      entityId: draftDoc.id,
      fileName: "draft.pdf",
      storageKey: draftKey,
      mimeType: "application/pdf",
      sizeBytes: minimalPdf.length,
    },
  });

  // Published badge with a raster image.
  const publishedBadge = await prisma.trustCenterBadge.create({
    data: {
      title: `${PREFIX} badge`,
      published: true,
      imageKey: `${STORAGE_PREFIX}badge.png`,
    },
  });
  await storage.save(publishedBadge.imageKey, minimalPng);

  // Published badge WITHOUT an image (imageKey empty).
  await prisma.trustCenterBadge.create({
    data: { title: `${PREFIX} badge no image`, published: true, imageKey: "" },
  });

  const publishedSubprocessor = await prisma.trustCenterSubprocessor.create({
    data: {
      name: `${PREFIX} subprocessor published`,
      published: true,
      logoKey: `${STORAGE_PREFIX}subprocessor-published.png`,
    },
  });
  await storage.save(publishedSubprocessor.logoKey, minimalPng);

  const draftSubprocessor = await prisma.trustCenterSubprocessor.create({
    data: {
      name: `${PREFIX} subprocessor draft`,
      published: false,
      logoKey: `${STORAGE_PREFIX}subprocessor-draft.png`,
    },
  });
  await storage.save(draftSubprocessor.logoKey, minimalPng);
});

afterAll(async () => {
  await cleanup();
  // Restore trustcenter settings.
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

describe("trust center public routes (integration)", () => {
  it("download serves a published document with correct headers", async () => {
    const document = await prisma.trustCenterDocument.findFirstOrThrow({
      where: { title: `${PREFIX} published` },
    });
    const response = await routeParams(downloadDocument, document.id);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toContain("inline");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    const body = await response.arrayBuffer();
    expect(new Uint8Array(body).length).toBe(minimalPdf.length);
  });

  it("download 404s for an unpublished draft", async () => {
    const document = await prisma.trustCenterDocument.findFirstOrThrow({
      where: { title: `${PREFIX} draft` },
    });
    const response = await routeParams(downloadDocument, document.id);
    expect(response.status).toBe(404);
  });

  it("download 404s for an unknown id", async () => {
    const response = await routeParams(downloadDocument, "cmt-nonexistent");
    expect(response.status).toBe(404);
  });

  it("download 404s when the trust center is disabled", async () => {
    const document = await prisma.trustCenterDocument.findFirstOrThrow({
      where: { title: `${PREFIX} published` },
    });
    const current = await getTrustCenterSettings();
    await updateTrustCenterSettings({ ...current, enabled: false });

    const response = await routeParams(downloadDocument, document.id);
    expect(response.status).toBe(404);

    // Re-enable for the remaining tests.
    await updateTrustCenterSettings({ ...current, enabled: true });
  });

  it("badge image serves published raster images with no-store caching", async () => {
    resetRateLimitStore();
    const badge = await prisma.trustCenterBadge.findFirstOrThrow({
      where: { title: `${PREFIX} badge` },
    });
    const response = await routeParams(badgeImage, badge.id);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Authorization, Cookie");
  });

  it("document, badge, subprocessor, and manager preview image limits use separate buckets", async () => {
    const badge = await prisma.trustCenterBadge.findFirstOrThrow({
      where: { title: `${PREFIX} badge` },
    });
    const document = await prisma.trustCenterDocument.findFirstOrThrow({
      where: { title: `${PREFIX} published` },
    });
    const publishedSubprocessor =
      await prisma.trustCenterSubprocessor.findFirstOrThrow({
        where: { name: `${PREFIX} subprocessor published` },
      });
    const draftSubprocessor =
      await prisma.trustCenterSubprocessor.findFirstOrThrow({
        where: { name: `${PREFIX} subprocessor draft` },
      });
    const current = await getTrustCenterSettings();
    await updateTrustCenterSettings({ ...current, downloadsPerMin: 1 });
    resetRateLimitStore();
    const exhaust = (namespace: string, limit: number) => {
      while (rateLimit(namespace, "unknown", limit)) {
        // Fill the bucket until the limiter rejects the next request.
      }
    };
    try {
      const firstDocument = await routeParams(downloadDocument, document.id);
      expect(firstDocument.status).toBe(200);
      const secondDocument = await routeParams(downloadDocument, document.id);
      expect(secondDocument.status).toBe(404);
      expect(secondDocument.headers.get("retry-after")).toBeTruthy();

      const firstBadge = await routeParams(badgeImage, badge.id);
      expect(firstBadge.status).toBe(200);
      const secondBadge = await routeParams(badgeImage, badge.id);
      expect(secondBadge.status).toBe(200);

      const publishedLogo = await routeParams(
        subprocessorImage,
        publishedSubprocessor.id,
      );
      expect(publishedLogo.status).toBe(200);

      authState.session = {
        user: {
          id: "manager-user",
          roleId: "manager-role",
          permissions: [PERMISSIONS.TRUSTCENTER_MANAGE],
        },
      };
      const previewRequest = () =>
        subprocessorImage(
          new Request(
            `http://localhost:3000/api/trust/subprocessors/${draftSubprocessor.id}/image`,
            { headers: { cookie: "authjs.session-token=test" } },
          ),
          { params: Promise.resolve({ id: draftSubprocessor.id }) },
        );
      expect((await previewRequest()).status).toBe(200);

      exhaust(
        TRUST_IMAGE_PREVIEW_RATE_NAMESPACE,
        TRUST_IMAGE_PREVIEW_RATE_LIMIT_PER_MIN,
      );
      const limitedPreview = await previewRequest();
      expect(limitedPreview.status).toBe(404);
      expect(limitedPreview.headers.get("retry-after")).toBeTruthy();
      expect(
        (await routeParams(subprocessorImage, publishedSubprocessor.id)).status,
      ).toBe(200);

      exhaust(
        TRUST_SUBPROCESSOR_IMAGE_RATE_NAMESPACE,
        TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
      );
      const limitedSubprocessor = await routeParams(
        subprocessorImage,
        publishedSubprocessor.id,
      );
      expect(limitedSubprocessor.status).toBe(404);
      expect(limitedSubprocessor.headers.get("retry-after")).toBeTruthy();
      expect((await routeParams(badgeImage, badge.id)).status).toBe(200);

      exhaust(
        TRUST_BADGE_IMAGE_RATE_NAMESPACE,
        TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
      );
      const limitedBadge = await routeParams(badgeImage, badge.id);
      expect(limitedBadge.status).toBe(404);
      expect(limitedBadge.headers.get("retry-after")).toBeTruthy();
    } finally {
      resetRateLimitStore();
      await updateTrustCenterSettings(current);
    }
  });

  it("badge image 404s for a published badge without an image", async () => {
    const badge = await prisma.trustCenterBadge.findFirstOrThrow({
      where: { title: `${PREFIX} badge no image` },
    });
    const response = await routeParams(badgeImage, badge.id);
    expect(response.status).toBe(404);
  });

  it("badge image 404s for an unknown id", async () => {
    const response = await routeParams(badgeImage, "cmt-nonexistent");
    expect(response.status).toBe(404);
  });

  it("badge image 404s when the trust center is disabled", async () => {
    const badge = await prisma.trustCenterBadge.findFirstOrThrow({
      where: { title: `${PREFIX} badge` },
    });
    const current = await getTrustCenterSettings();
    await updateTrustCenterSettings({ ...current, enabled: false });

    const response = await routeParams(badgeImage, badge.id);
    expect(response.status).toBe(404);

    await updateTrustCenterSettings({ ...current, enabled: true });
  });

  it("subprocessor logo serves published items without public caching", async () => {
    const subprocessor = await prisma.trustCenterSubprocessor.findFirstOrThrow({
      where: { name: `${PREFIX} subprocessor published` },
    });
    const response = await routeParams(subprocessorImage, subprocessor.id);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Authorization, Cookie");
  });

  it("draft subprocessor logo 404s for unauthenticated requests", async () => {
    const subprocessor = await prisma.trustCenterSubprocessor.findFirstOrThrow({
      where: { name: `${PREFIX} subprocessor draft` },
    });
    const response = await routeParams(subprocessorImage, subprocessor.id);
    expect(response.status).toBe(404);
  });

  it("draft subprocessor logo is served privately to trust-center managers", async () => {
    const subprocessor = await prisma.trustCenterSubprocessor.findFirstOrThrow({
      where: { name: `${PREFIX} subprocessor draft` },
    });
    authState.session = {
      user: {
        id: "manager-user",
        roleId: "manager-role",
        permissions: [PERMISSIONS.TRUSTCENTER_MANAGE],
      },
    };
    const response = await subprocessorImage(
      new Request(
        `http://localhost:3000/api/trust/subprocessors/${subprocessor.id}/image`,
        { headers: { cookie: "authjs.session-token=test" } },
      ),
      { params: Promise.resolve({ id: subprocessor.id }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Authorization, Cookie");
  });

  it("draft subprocessor logo remains hidden from authenticated non-managers", async () => {
    const subprocessor = await prisma.trustCenterSubprocessor.findFirstOrThrow({
      where: { name: `${PREFIX} subprocessor draft` },
    });
    authState.session = {
      user: {
        id: "viewer-user",
        roleId: "viewer-role",
        permissions: [PERMISSIONS.VENDORS_VIEW],
      },
    };
    const response = await subprocessorImage(
      new Request(
        `http://localhost:3000/api/trust/subprocessors/${subprocessor.id}/image`,
        { headers: { cookie: "authjs.session-token=test" } },
      ),
      { params: Promise.resolve({ id: subprocessor.id }) },
    );
    expect(response.status).toBe(404);
  });
});
