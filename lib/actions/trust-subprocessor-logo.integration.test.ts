import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn().mockResolvedValue(undefined),
  getCurrentUser: vi.fn().mockResolvedValue(null),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

// Server actions request translations from the Next request context. These
// tests invoke the actions directly, outside a request, so return a pass-through
// translator; the assertions here cover persistence, not message text.
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/public-fetch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/public-fetch")>();
  return {
    ...actual,
    fetchPinnedHttps: vi.fn(async (target: { url: URL }) => {
      const href = target.url.href;
      if (href.includes("oversize")) {
        return { ok: false, reason: "tooLarge" };
      }
      if (href.includes("failed")) {
        return { ok: false, reason: "network" };
      }
      if (href.includes("crash")) {
        throw new Error("synchronous https request failure");
      }
      if (href.includes("status404")) {
        return {
          ok: true,
          status: 404,
          headers: new Headers({ "content-type": "image/png" }),
          body: minimalPng,
        };
      }
      if (href.includes("largeheader")) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            "content-type": "image/png",
            "content-length": String(3 * 1024 * 1024),
          }),
          body: minimalPng,
        };
      }
      if (href.includes("notimage")) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "text/plain" }),
          body: Buffer.from("just text"),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "image/png" }),
        body: minimalPng,
      };
    }),
  };
});

import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { MANAGED_STORAGE_PREFIX } from "@/lib/storage/keys";
import { saveTrustSubprocessorAction } from "@/lib/actions/trust-center";

const minimalPng = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7,
]);

const PREFIX = "TC-SUB-LOGO";

async function cleanup(): Promise<void> {
  const subprocessors = await prisma.trustCenterSubprocessor.findMany({
    where: { name: { startsWith: PREFIX } },
  });
  for (const subprocessor of subprocessors) {
    if (subprocessor.logoKey) {
      await storage.delete(subprocessor.logoKey).catch(() => {
        // file already gone
      });
    }
  }
  await prisma.trustCenterSubprocessor.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
}

function formDataWith(
  fields: Record<string, string | boolean | File>,
): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === "boolean") {
      if (value) formData.set(key, "on");
    } else {
      formData.set(key, value);
    }
  }
  return formData;
}

function testFile(name: string, buffer: Buffer): File {
  return new File([new Uint8Array(buffer)], name, { type: "image/png" });
}

beforeAll(async () => {
  await cleanup();
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("subprocessor logo (integration)", () => {
  it("stores an uploaded logo", async () => {
    const created = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({
        name: `${PREFIX} Upload`,
        published: true,
        logoFile: testFile("logo.png", minimalPng),
      }),
    );
    expect(created?.ok).toBe(true);

    const subprocessor = await prisma.trustCenterSubprocessor.findFirstOrThrow({
      where: { name: `${PREFIX} Upload` },
    });
    expect(
      subprocessor.logoKey.startsWith(
        `${MANAGED_STORAGE_PREFIX}trust-subprocessor-`,
      ),
    ).toBe(true);
    await expect(storage.read(subprocessor.logoKey)).resolves.toBeTruthy();
  });

  it("fetches and stores a pasted image URL", async () => {
    const created = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({
        name: `${PREFIX} URL`,
        published: true,
        logoUrl: "https://cdn.example.test/logo.png",
      }),
    );
    expect(created?.ok).toBe(true);

    const subprocessor = await prisma.trustCenterSubprocessor.findFirstOrThrow({
      where: { name: `${PREFIX} URL` },
    });
    expect(
      subprocessor.logoKey.startsWith(
        `${MANAGED_STORAGE_PREFIX}trust-subprocessor-`,
      ),
    ).toBe(true);
    await expect(storage.read(subprocessor.logoKey)).resolves.toBeTruthy();
  });

  it("rejects internal-network image URLs without fetching", async () => {
    const created = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({
        name: `${PREFIX} Internal`,
        published: true,
        logoUrl: "https://192.168.1.5/logo.png",
      }),
    );
    expect(created?.ok).toBe(false);

    const stored = await prisma.trustCenterSubprocessor.findFirst({
      where: { name: `${PREFIX} Internal` },
    });
    expect(stored).toBeNull();
  });

  it("rejects URLs returning non-raster content", async () => {
    const created = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({
        name: `${PREFIX} NotImage`,
        published: true,
        logoUrl: "https://cdn.example.test/notimage",
      }),
    );
    expect(created?.ok).toBe(false);

    const stored = await prisma.trustCenterSubprocessor.findFirst({
      where: { name: `${PREFIX} NotImage` },
    });
    expect(stored).toBeNull();
  });

  it("maps fetch size, status, and network failures to errors without storing", async () => {
    for (const slug of ["oversize", "largeheader", "status404", "failed"]) {
      const created = await saveTrustSubprocessorAction(
        undefined,
        formDataWith({
          name: `${PREFIX} ${slug}`,
          published: true,
          logoUrl: `https://cdn.example.test/${slug}`,
        }),
      );
      expect(created?.ok).toBe(false);
    }
    expect(
      await prisma.trustCenterSubprocessor.count({
        where: {
          name: {
            in: ["oversize", "largeheader", "status404", "failed"].map(
              (slug) => `${PREFIX} ${slug}`,
            ),
          },
        },
      }),
    ).toBe(0);
  });

  it("returns a logoUrl field error when fetching a malformed URL throws", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const created = await saveTrustSubprocessorAction(
        undefined,
        formDataWith({
          name: `${PREFIX} Malformed`,
          published: true,
          logoUrl: "https://cdn.example.test:0/crash",
        }),
      );
      expect(created).toEqual({
        ok: false,
        message: "errors.imageFetchFailed",
        field: "logoUrl",
      });
      expect(consoleError).toHaveBeenCalled();
      expect(
        await prisma.trustCenterSubprocessor.count({
          where: { name: `${PREFIX} Malformed` },
        }),
      ).toBe(0);
    } finally {
      consoleError.mockRestore();
    }
  });
});
