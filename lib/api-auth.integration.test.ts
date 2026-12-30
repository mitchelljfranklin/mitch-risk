import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// API-key auth must not depend on a browser session — force the session path
// to miss so the Bearer-token branch is exercised against the real database.
vi.mock("@/lib/auth", () => ({ auth: async () => null }));

import { authenticateRequest } from "@/lib/api-auth";
import { RateLimitedError } from "@/lib/api-errors";
import { generateApiKey, hashApiKey } from "@/lib/api-keys";
import { ensureSystemRoles, getRoleByName } from "@/lib/db/roles";
import { deleteUser } from "@/lib/db/users";
import {
  ALL_PERMISSIONS,
  PERMISSIONS,
  SYSTEM_ROLE_NAMES,
} from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { resetRateLimitStore } from "@/lib/rate-limit";

const VIEWER_EMAIL = "apikey-viewer@example.test";
const DELETED_CREATOR_EMAIL = "apikey-deleted-creator@example.test";
const KEY_NAME = "P64 full-access key";
const SCOPED_KEY_NAME = "P64 scoped key";
const DELETED_CREATOR_KEY_NAME = "P64 deleted-creator key";
const LIFECYCLE_KEY_NAMES = [
  "P64 disabled key",
  "P64 expired key",
  "P64 ip-blocked key",
  "P64 custom-limit key",
];

let fullKey = "";
let keyId = "";
let scopedKey = "";
let viewerId = "";
let viewerRoleId = "";
// Restored in afterAll so a pre-existing api.enabled value (e.g. someone
// running the suite against their own database) survives the run.
let previousApiEnabled: {
  id: string;
  category: string;
  value: unknown;
} | null = null;

async function cleanup() {
  await prisma.apiKey.deleteMany({
    where: {
      name: {
        in: [
          KEY_NAME,
          SCOPED_KEY_NAME,
          DELETED_CREATOR_KEY_NAME,
          ...LIFECYCLE_KEY_NAMES,
        ],
      },
    },
  });
  await prisma.user.deleteMany({
    where: { email: { in: [VIEWER_EMAIL, DELETED_CREATOR_EMAIL] } },
  });
}

beforeAll(async () => {
  await cleanup();
  const existingSetting = await prisma.appSetting.findUnique({
    where: { key: "api.enabled" },
  });
  if (existingSetting) {
    previousApiEnabled = {
      id: existingSetting.id,
      category: existingSetting.category,
      value: existingSetting.value,
    };
  }
  await ensureSystemRoles();
  const viewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.VIEWER);
  if (!viewerRole) throw new Error("viewer role not found");
  viewerRoleId = viewerRole.id;

  const viewer = await prisma.user.create({
    data: {
      name: "API Viewer",
      email: VIEWER_EMAIL,
      passwordHash: "x",
      roleId: viewerRole.id,
    },
  });
  viewerId = viewer.id;

  const generated = generateApiKey();
  fullKey = generated.fullKey;
  const key = await prisma.apiKey.create({
    data: {
      name: KEY_NAME,
      keyHash: await hashApiKey(fullKey),
      keyPrefix: generated.keyPrefix,
      prefix: generated.displayPrefix,
      createdBy: viewer.id,
      permissions: ALL_PERMISSIONS as string[],
    },
  });
  keyId = key.id;

  const scopedGenerated = generateApiKey();
  scopedKey = scopedGenerated.fullKey;
  await prisma.apiKey.create({
    data: {
      name: SCOPED_KEY_NAME,
      keyHash: await hashApiKey(scopedKey),
      keyPrefix: scopedGenerated.keyPrefix,
      prefix: scopedGenerated.displayPrefix,
      createdBy: viewer.id,
      permissions: [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW],
    },
  });
  await prisma.appSetting.upsert({
    where: { key: "api.enabled" },
    update: { value: true },
    create: { key: "api.enabled", category: "api", value: true },
  });
});

afterAll(async () => {
  await prisma.$transaction([
    prisma.appSetting.deleteMany({ where: { key: "api.enabled" } }),
    ...(previousApiEnabled
      ? [
          prisma.appSetting.create({
            data: {
              id: previousApiEnabled.id,
              key: "api.enabled",
              category: previousApiEnabled.category,
              value: previousApiEnabled.value as never,
            },
          }),
        ]
      : []),
  ]);
  await cleanup();
  await prisma.$disconnect();
});

function bearerRequest(): Request {
  return new Request("http://localhost/api/v1/vendors", {
    headers: { authorization: `Bearer ${fullKey}` },
  });
}

function scopedBearerRequest(): Request {
  return new Request("http://localhost/api/v1/vendors", {
    headers: { authorization: `Bearer ${scopedKey}` },
  });
}

describe("API key authentication (integration)", () => {
  it("limits a full-access key to the creator's current permissions", async () => {
    const auth = await authenticateRequest(bearerRequest());
    expect(auth).not.toBeNull();
    expect(auth?.method).toBe("apikey");
    expect(auth?.userId).toBe(viewerId);
    expect(auth?.permissions).toContain(PERMISSIONS.VENDORS_VIEW);
    expect(auth?.permissions).toContain(PERMISSIONS.PROFILE_VIEW);
    // Stored key had ALL_PERMISSIONS, but the Viewer creator bounds it.
    expect(auth?.permissions).not.toContain(PERMISSIONS.API_MANAGE);
    expect(auth?.permissions).not.toContain(PERMISSIONS.AUDIT_VIEW);
    expect(auth?.permissions).not.toContain(PERMISSIONS.ASSESSMENTS_DELETE);
    expect(auth?.permissions).not.toContain(PERMISSIONS.SETTINGS_MANAGE);
  });

  it("rejects keys while the creator is disabled", async () => {
    await prisma.user.update({
      where: { id: viewerId },
      data: { disabled: true },
    });
    try {
      await expect(authenticateRequest(bearerRequest())).resolves.toBeNull();
    } finally {
      await prisma.user.update({
        where: { id: viewerId },
        data: { disabled: false },
      });
      resetRateLimitStore();
    }
  });

  it("intersects key permissions with a narrowed creator role", async () => {
    const narrowedRole = await prisma.role.create({
      data: {
        name: `P64 narrowed role ${Date.now()}`,
        permissions: [PERMISSIONS.VENDORS_VIEW],
      },
    });
    await prisma.user.update({
      where: { id: viewerId },
      data: { roleId: narrowedRole.id },
    });
    try {
      const auth = await authenticateRequest(bearerRequest());
      expect(auth).not.toBeNull();
      expect(auth?.permissions).toEqual([PERMISSIONS.VENDORS_VIEW]);
    } finally {
      await prisma.user.update({
        where: { id: viewerId },
        data: { roleId: viewerRoleId },
      });
      await prisma.role.delete({ where: { id: narrowedRole.id } });
      resetRateLimitStore();
    }
  });

  it("disables and rejects keys when the creator is deleted", async () => {
    const creator = await prisma.user.create({
      data: {
        name: "API Deleted Creator",
        email: DELETED_CREATOR_EMAIL,
        passwordHash: "x",
        roleId: viewerRoleId,
      },
    });
    const generated = generateApiKey();
    const key = await prisma.apiKey.create({
      data: {
        name: DELETED_CREATOR_KEY_NAME,
        keyHash: await hashApiKey(generated.fullKey),
        keyPrefix: generated.keyPrefix,
        prefix: generated.displayPrefix,
        createdBy: creator.id,
        permissions: [PERMISSIONS.VENDORS_VIEW],
      },
    });
    const request = new Request("http://localhost/api/v1/vendors", {
      headers: { authorization: `Bearer ${generated.fullKey}` },
    });
    await expect(authenticateRequest(request)).resolves.toMatchObject({
      userId: creator.id,
    });

    await deleteUser(creator.id);

    const orphaned = await prisma.apiKey.findUnique({ where: { id: key.id } });
    expect(orphaned).not.toBeNull();
    expect(orphaned?.createdBy).toBeNull();
    expect(orphaned?.disabled).toBe(true);
    await expect(authenticateRequest(request)).resolves.toBeNull();
  });

  it("rejects disabled, expired, and IP-blocked keys", async () => {
    const disabledGenerated = generateApiKey();
    const expiredGenerated = generateApiKey();
    const ipBlockedGenerated = generateApiKey();
    await prisma.apiKey.createMany({
      data: [
        {
          name: "P64 disabled key",
          keyHash: await hashApiKey(disabledGenerated.fullKey),
          keyPrefix: disabledGenerated.keyPrefix,
          prefix: disabledGenerated.displayPrefix,
          createdBy: viewerId,
          disabled: true,
          permissions: [PERMISSIONS.VENDORS_VIEW],
        },
        {
          name: "P64 expired key",
          keyHash: await hashApiKey(expiredGenerated.fullKey),
          keyPrefix: expiredGenerated.keyPrefix,
          prefix: expiredGenerated.displayPrefix,
          createdBy: viewerId,
          expiresAt: new Date(Date.now() - 1000),
          permissions: [PERMISSIONS.VENDORS_VIEW],
        },
        {
          name: "P64 ip-blocked key",
          keyHash: await hashApiKey(ipBlockedGenerated.fullKey),
          keyPrefix: ipBlockedGenerated.keyPrefix,
          prefix: ipBlockedGenerated.displayPrefix,
          createdBy: viewerId,
          allowedIps: "203.0.113.10",
          permissions: [PERMISSIONS.VENDORS_VIEW],
        },
      ],
    });

    for (const key of [
      disabledGenerated.fullKey,
      expiredGenerated.fullKey,
      ipBlockedGenerated.fullKey,
    ]) {
      resetRateLimitStore();
      const request = new Request("http://localhost/api/v1/vendors", {
        headers: { authorization: `Bearer ${key}` },
      });
      await expect(authenticateRequest(request)).resolves.toBeNull();
    }
    await prisma.apiKey.deleteMany({
      where: {
        name: {
          in: ["P64 disabled key", "P64 expired key", "P64 ip-blocked key"],
        },
      },
    });
  });

  it("honours a custom per-key rate limit above the default", async () => {
    const generated = generateApiKey();
    await prisma.apiKey.create({
      data: {
        name: "P64 custom-limit key",
        keyHash: await hashApiKey(generated.fullKey),
        keyPrefix: generated.keyPrefix,
        prefix: generated.displayPrefix,
        createdBy: viewerId,
        rateLimitPerMin: 2,
        permissions: [PERMISSIONS.VENDORS_VIEW],
      },
    });
    const request = () =>
      new Request("http://localhost/api/v1/vendors", {
        headers: { authorization: `Bearer ${generated.fullKey}` },
      });
    resetRateLimitStore();
    try {
      await expect(authenticateRequest(request())).resolves.toMatchObject({
        method: "apikey",
      });
      await expect(authenticateRequest(request())).resolves.toMatchObject({
        method: "apikey",
      });
      await expect(authenticateRequest(request())).rejects.toBeInstanceOf(
        RateLimitedError,
      );
    } finally {
      resetRateLimitStore();
      await prisma.apiKey.deleteMany({
        where: { name: "P64 custom-limit key" },
      });
    }
  });

  it("scoped key has only the granted permissions", async () => {
    const auth = await authenticateRequest(scopedBearerRequest());
    expect(auth).not.toBeNull();
    expect(auth?.method).toBe("apikey");
    expect(auth?.permissions).toContain(PERMISSIONS.VENDORS_VIEW);
    expect(auth?.permissions).toContain(PERMISSIONS.ASSESSMENTS_VIEW);
    expect(auth?.permissions).not.toContain(PERMISSIONS.VENDORS_CREATE);
    expect(auth?.permissions).not.toContain(PERMISSIONS.API_MANAGE);
    expect(auth?.permissions).not.toContain(PERMISSIONS.ASSESSMENTS_DELETE);
  });

  it("scoped key lacks full access markers", async () => {
    const auth = await authenticateRequest(scopedBearerRequest());
    expect(auth).not.toBeNull();
    expect(auth?.permissions.length).toBe(2);
  });

  it("increments requestCount on each successful authentication", async () => {
    const key = await prisma.apiKey.findUnique({ where: { id: keyId } });
    const startingCount = key?.requestCount ?? 0;

    await authenticateRequest(bearerRequest());
    const afterFirst = await prisma.apiKey.findUnique({
      where: { id: keyId },
    });
    expect(afterFirst?.requestCount).toBe(startingCount + 1);

    await authenticateRequest(bearerRequest());
    const afterSecond = await prisma.apiKey.findUnique({
      where: { id: keyId },
    });
    expect(afterSecond?.requestCount).toBe(startingCount + 2);
  });
});
