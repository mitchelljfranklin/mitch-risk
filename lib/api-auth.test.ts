import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  getClientIp: vi.fn(),
  appSettingFindUnique: vi.fn(),
  apiKeyFindMany: vi.fn(),
  apiKeyUpdate: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/client-ip", () => ({ getClientIp: mocks.getClientIp }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    appSetting: { findUnique: mocks.appSettingFindUnique },
    apiKey: { findMany: mocks.apiKeyFindMany, update: mocks.apiKeyUpdate },
  },
}));
vi.mock("@/lib/api-keys", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-keys")>();
  return {
    ...actual,
    verifyApiKey: vi.fn(async (key: string, hash: string) => key === hash),
  };
});

import {
  API_DEFAULT_RATE_LIMIT_CACHE_TTL_MS,
  API_KEY_RATE_LIMIT_CACHE_MAX_ENTRIES,
  API_KEY_RATE_LIMIT_CACHE_TTL_MS,
  authenticateRequest,
  getApiKeyRateLimitCacheSize,
  resetApiAuthCaches,
} from "@/lib/api-auth";
import { verifyApiKey } from "@/lib/api-keys";
import { RateLimitedError } from "@/lib/api-errors";
import { resetRateLimitStore } from "@/lib/rate-limit";

const FULL_KEY = `mrk_abcd1234.${"a".repeat(48)}`;

function apiKey(overrides: Record<string, unknown> = {}) {
  return {
    id: "key-1",
    name: "Test key",
    keyHash: FULL_KEY,
    keyPrefix: "mrk_abcd1234",
    prefix: "mrk_abcd1234…",
    createdBy: "user-1",
    disabled: false,
    expiresAt: null,
    lastUsedAt: null,
    requestCount: 0,
    allowedIps: "",
    rateLimitPerMin: null,
    permissions: ["vendors:view"],
    createdAt: new Date("2026-01-01T00:00:00Z"),
    creator: {
      id: "user-1",
      disabled: false,
      role: { permissions: ["vendors:view"] },
    },
    ...overrides,
  };
}

function bearerRequest(key = FULL_KEY): Request {
  return new Request("http://localhost/api/v1/vendors", {
    headers: { authorization: `Bearer ${key}` },
  });
}

describe("authenticateRequest", () => {
  beforeEach(() => {
    resetRateLimitStore();
    resetApiAuthCaches();
    mocks.auth.mockReset();
    mocks.getClientIp.mockReset();
    mocks.appSettingFindUnique.mockReset();
    mocks.apiKeyFindMany.mockReset();
    mocks.apiKeyUpdate.mockReset();
    mocks.auth.mockResolvedValue(null);
    mocks.getClientIp.mockReturnValue("203.0.113.10");
    mocks.appSettingFindUnique.mockImplementation(async ({ where }) => {
      if (where.key === "api.enabled") return { value: true };
      if (where.key === "api.defaultRateLimitPerMin") return { value: 30 };
      return null;
    });
    mocks.apiKeyUpdate.mockResolvedValue({});
  });

  afterEach(() => {
    resetRateLimitStore();
    resetApiAuthCaches();
  });

  it("rate-limits browser-session API calls per user", async () => {
    mocks.auth.mockResolvedValue({
      user: {
        id: "u1",
        roleId: "r1",
        permissions: ["vendors:view"],
      },
    });
    mocks.appSettingFindUnique.mockImplementation(async ({ where }) => {
      if (where.key === "api.defaultRateLimitPerMin") return { value: 1 };
      return null;
    });

    await expect(
      authenticateRequest(new Request("http://localhost/api/v1/vendors")),
    ).resolves.toMatchObject({ method: "session", userId: "u1" });
    await expect(
      authenticateRequest(new Request("http://localhost/api/v1/vendors")),
    ).rejects.toBeInstanceOf(RateLimitedError);
  });

  it("lets session-authenticated media requests skip the API session limiter", async () => {
    mocks.auth.mockResolvedValue({
      user: {
        id: "u1",
        roleId: "r1",
        permissions: ["vendors:view"],
      },
    });
    mocks.appSettingFindUnique.mockImplementation(async ({ where }) => {
      if (where.key === "api.defaultRateLimitPerMin") return { value: 1 };
      return null;
    });

    for (let request = 0; request < 3; request++) {
      await expect(
        authenticateRequest(new Request("http://localhost/api/files/e1"), {
          applySessionRateLimit: false,
        }),
      ).resolves.toMatchObject({ method: "session", userId: "u1" });
    }
  });

  it("applies a custom per-key rate limit before bcrypt work", async () => {
    mocks.apiKeyFindMany.mockResolvedValue([apiKey({ rateLimitPerMin: 2 })]);
    const verifyMock = vi.mocked(verifyApiKey);
    verifyMock.mockClear();

    await expect(authenticateRequest(bearerRequest())).resolves.toMatchObject({
      method: "apikey",
      apiKeyId: "key-1",
    });
    await expect(authenticateRequest(bearerRequest())).resolves.not.toBeNull();
    expect(verifyMock).toHaveBeenCalledTimes(2);
    expect(mocks.apiKeyFindMany).toHaveBeenCalledTimes(2);
    await expect(authenticateRequest(bearerRequest())).rejects.toBeInstanceOf(
      RateLimitedError,
    );
    expect(mocks.apiKeyFindMany).toHaveBeenCalledTimes(2);
    expect(verifyMock).toHaveBeenCalledTimes(2);
  });

  it("skips disabled and expired keys and rejects disallowed IPs", async () => {
    mocks.apiKeyFindMany.mockImplementation(async ({ where }) => {
      return [
        apiKey({ id: "disabled", disabled: true }),
        apiKey({
          id: "expired",
          keyHash: FULL_KEY,
          expiresAt: new Date("2020-01-01T00:00:00Z"),
        }),
        apiKey({
          id: "ip-blocked",
          allowedIps: "198.51.100.1",
        }),
      ].filter((key) => !key.disabled && key.keyPrefix === where.keyPrefix);
    });

    await expect(authenticateRequest(bearerRequest())).resolves.toBeNull();
    expect(mocks.apiKeyUpdate).not.toHaveBeenCalled();
  });

  it("rejects keys whose creator is missing or disabled", async () => {
    mocks.apiKeyFindMany.mockResolvedValue([
      apiKey({ id: "missing-creator", creator: null }),
    ]);
    await expect(authenticateRequest(bearerRequest())).resolves.toBeNull();

    mocks.apiKeyFindMany.mockResolvedValue([
      apiKey({
        id: "disabled-creator",
        creator: {
          id: "user-1",
          disabled: true,
          role: { permissions: ["vendors:view"] },
        },
      }),
    ]);
    await expect(authenticateRequest(bearerRequest())).resolves.toBeNull();
    expect(mocks.apiKeyUpdate).not.toHaveBeenCalled();
  });

  it("intersects stored permissions with the creator's current role", async () => {
    mocks.apiKeyFindMany.mockResolvedValue([
      apiKey({
        permissions: ["vendors:view", "vendors:create", "api:manage"],
        creator: {
          id: "user-1",
          disabled: false,
          role: { permissions: ["vendors:view", "assessments:view"] },
        },
      }),
    ]);

    await expect(authenticateRequest(bearerRequest())).resolves.toMatchObject({
      userId: "user-1",
      permissions: ["vendors:view"],
      method: "apikey",
    });
  });

  it("checks the failed-attempt bucket before database or bcrypt work", async () => {
    mocks.apiKeyFindMany.mockResolvedValue([]);
    for (let attempt = 0; attempt < 30; attempt++) {
      await expect(authenticateRequest(bearerRequest())).resolves.toBeNull();
    }
    expect(mocks.apiKeyFindMany).toHaveBeenCalledTimes(30);
    mocks.apiKeyFindMany.mockClear();
    mocks.appSettingFindUnique.mockClear();

    await expect(authenticateRequest(bearerRequest())).rejects.toBeInstanceOf(
      RateLimitedError,
    );
    expect(mocks.apiKeyFindMany).not.toHaveBeenCalled();
    expect(mocks.appSettingFindUnique).not.toHaveBeenCalled();

    mocks.getClientIp.mockReturnValue("203.0.113.11");
    mocks.apiKeyFindMany.mockResolvedValue([apiKey()]);
    await expect(authenticateRequest(bearerRequest())).resolves.toMatchObject({
      method: "apikey",
      apiKeyId: "key-1",
    });
  });

  it("accounts for and rate-limits failed bearer attempts while API is disabled", async () => {
    mocks.apiKeyFindMany.mockResolvedValue([]);
    mocks.appSettingFindUnique.mockImplementation(async ({ where }) => {
      if (where.key === "api.enabled") return { value: false };
      return null;
    });
    mocks.appSettingFindUnique.mockClear();

    for (let attempt = 0; attempt < 30; attempt++) {
      await expect(authenticateRequest(bearerRequest())).resolves.toBeNull();
    }
    const queriedKeys = mocks.appSettingFindUnique.mock.calls.map(
      (call) =>
        (call[0] as { where?: { key?: string } } | undefined)?.where?.key,
    );
    expect(queriedKeys).toEqual(Array(30).fill("api.enabled"));
    expect(mocks.apiKeyFindMany).not.toHaveBeenCalled();

    mocks.appSettingFindUnique.mockClear();
    await expect(authenticateRequest(bearerRequest())).rejects.toBeInstanceOf(
      RateLimitedError,
    );
    expect(mocks.appSettingFindUnique).not.toHaveBeenCalled();
    expect(mocks.apiKeyFindMany).not.toHaveBeenCalled();
  });

  it("bounds cached-prefix failures across multiple prefixes per client IP", async () => {
    const keyA = `mrk_aaaa0001.${"a".repeat(48)}`;
    const keyB = `mrk_aaaa0002.${"b".repeat(48)}`;
    const wrongA = `mrk_aaaa0001.${"z".repeat(48)}`;
    const wrongB = `mrk_aaaa0002.${"z".repeat(48)}`;
    const candidates = [
      apiKey({
        id: "key-a",
        keyHash: keyA,
        keyPrefix: "mrk_aaaa0001",
        rateLimitPerMin: 100,
      }),
      apiKey({
        id: "key-b",
        keyHash: keyB,
        keyPrefix: "mrk_aaaa0002",
        rateLimitPerMin: 100,
      }),
    ];
    mocks.apiKeyFindMany.mockImplementation(async ({ where }) =>
      candidates.filter((candidate) => candidate.keyPrefix === where.keyPrefix),
    );

    await expect(
      authenticateRequest(bearerRequest(keyA)),
    ).resolves.toMatchObject({
      apiKeyId: "key-a",
    });
    await expect(
      authenticateRequest(bearerRequest(keyB)),
    ).resolves.toMatchObject({
      apiKeyId: "key-b",
    });
    const verifyMock = vi.mocked(verifyApiKey);
    verifyMock.mockClear();
    mocks.apiKeyFindMany.mockClear();

    for (let attempt = 0; attempt < 30; attempt++) {
      const wrongKey = attempt % 2 === 0 ? wrongA : wrongB;
      await expect(
        authenticateRequest(bearerRequest(wrongKey)),
      ).resolves.toBeNull();
    }
    expect(mocks.apiKeyFindMany).toHaveBeenCalledTimes(30);
    expect(verifyMock).toHaveBeenCalledTimes(30);

    mocks.apiKeyFindMany.mockClear();
    verifyMock.mockClear();
    await expect(
      authenticateRequest(bearerRequest(wrongA)),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(mocks.apiKeyFindMany).not.toHaveBeenCalled();
    expect(verifyMock).not.toHaveBeenCalled();
  });

  it("caches the default API rate limit for prechecks and refreshes it after TTL", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    try {
      mocks.appSettingFindUnique.mockImplementation(async ({ where }) => {
        if (where.key === "api.defaultRateLimitPerMin") return { value: 1 };
        return null;
      });
      const session = {
        user: { id: "u1", roleId: "r1", permissions: ["vendors:view"] },
      };
      mocks.auth.mockResolvedValue(session);

      await expect(
        authenticateRequest(new Request("http://localhost/api/v1/vendors")),
      ).resolves.toMatchObject({ method: "session", userId: "u1" });
      expect(mocks.appSettingFindUnique).toHaveBeenCalledTimes(1);
      await expect(
        authenticateRequest(new Request("http://localhost/api/v1/vendors")),
      ).rejects.toBeInstanceOf(RateLimitedError);
      expect(mocks.appSettingFindUnique).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(API_DEFAULT_RATE_LIMIT_CACHE_TTL_MS + 1);
      mocks.appSettingFindUnique.mockImplementation(async ({ where }) => {
        if (where.key === "api.defaultRateLimitPerMin") return { value: 100 };
        return null;
      });
      await expect(
        authenticateRequest(new Request("http://localhost/api/v1/vendors")),
      ).resolves.toMatchObject({ method: "session", userId: "u1" });
      expect(mocks.appSettingFindUnique).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops an expired cached default limit before precheck early returns", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    try {
      mocks.appSettingFindUnique.mockImplementation(async ({ where }) => {
        if (where.key === "api.defaultRateLimitPerMin") return { value: 1 };
        return null;
      });
      mocks.auth.mockResolvedValue({
        user: { id: "u1", roleId: "r1", permissions: ["vendors:view"] },
      });
      await expect(
        authenticateRequest(new Request("http://localhost/api/v1/vendors")),
      ).resolves.toMatchObject({ method: "session" });

      resetRateLimitStore();
      mocks.auth.mockResolvedValue(null);
      vi.advanceTimersByTime(API_DEFAULT_RATE_LIMIT_CACHE_TTL_MS + 1);
      mocks.appSettingFindUnique.mockClear();

      const malformed = () =>
        new Request("http://localhost/api/v1/vendors", {
          headers: { authorization: "Bearer short" },
        });
      await expect(authenticateRequest(malformed())).resolves.toBeNull();
      await expect(authenticateRequest(malformed())).resolves.toBeNull();
      expect(mocks.appSettingFindUnique).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("enforces a per-IP ceiling across rotating well-formed key prefixes", async () => {
    mocks.getClientIp.mockReturnValue("203.0.113.20");
    mocks.apiKeyFindMany.mockResolvedValue([]);
    for (let index = 0; index < 30; index++) {
      const prefix = `mrk_${index.toString(16).padStart(8, "0")}`;
      const key = `${prefix}.${"b".repeat(48)}`;
      await expect(authenticateRequest(bearerRequest(key))).resolves.toBeNull();
    }
    expect(mocks.apiKeyFindMany).toHaveBeenCalledTimes(30);
    mocks.apiKeyFindMany.mockClear();

    const nextKey = `mrk_ffffffff.${"b".repeat(48)}`;
    await expect(
      authenticateRequest(bearerRequest(nextKey)),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(mocks.apiKeyFindMany).not.toHaveBeenCalled();
  });

  it("keeps per-prefix failed-attempt limits isolated by client IP", async () => {
    mocks.apiKeyFindMany.mockResolvedValue([]);
    for (let attempt = 0; attempt < 30; attempt++) {
      await expect(authenticateRequest(bearerRequest())).resolves.toBeNull();
    }
    await expect(authenticateRequest(bearerRequest())).rejects.toBeInstanceOf(
      RateLimitedError,
    );
    expect(mocks.apiKeyFindMany).toHaveBeenCalledTimes(30);
    mocks.apiKeyFindMany.mockClear();

    mocks.getClientIp.mockReturnValue("203.0.113.21");
    await expect(authenticateRequest(bearerRequest())).resolves.toBeNull();
    expect(mocks.apiKeyFindMany).toHaveBeenCalledTimes(1);
  });

  it("lets a cached valid key bypass the per-IP failed-attempt ceiling", async () => {
    mocks.apiKeyFindMany.mockResolvedValue([apiKey({ rateLimitPerMin: 100 })]);
    await expect(authenticateRequest(bearerRequest())).resolves.toMatchObject({
      method: "apikey",
      apiKeyId: "key-1",
    });

    mocks.apiKeyFindMany.mockResolvedValue([]);
    for (let index = 0; index < 30; index++) {
      const prefix = `mrk_${index.toString(16).padStart(8, "0")}`;
      const key = `${prefix}.${"c".repeat(48)}`;
      await expect(authenticateRequest(bearerRequest(key))).resolves.toBeNull();
    }
    await expect(
      authenticateRequest(bearerRequest(`mrk_ffffffff.${"c".repeat(48)}`)),
    ).rejects.toBeInstanceOf(RateLimitedError);

    mocks.apiKeyFindMany.mockResolvedValue([apiKey({ rateLimitPerMin: 100 })]);
    await expect(authenticateRequest(bearerRequest())).resolves.toMatchObject({
      method: "apikey",
      apiKeyId: "key-1",
    });
  });

  it("fills the per-prefix failure bucket for cached prefixes even when the IP ceiling is full", async () => {
    mocks.apiKeyFindMany.mockResolvedValue([apiKey({ rateLimitPerMin: 100 })]);
    await expect(authenticateRequest(bearerRequest())).resolves.toMatchObject({
      apiKeyId: "key-1",
    });

    mocks.apiKeyFindMany.mockResolvedValue([]);
    for (let index = 0; index < 30; index++) {
      const prefix = `mrk_${index.toString(16).padStart(8, "0")}`;
      const key = `${prefix}.${"c".repeat(48)}`;
      await expect(authenticateRequest(bearerRequest(key))).resolves.toBeNull();
    }

    mocks.apiKeyFindMany.mockClear();
    const wrongSecret = `mrk_abcd1234.${"b".repeat(48)}`;
    for (let attempt = 0; attempt < 30; attempt++) {
      await expect(
        authenticateRequest(bearerRequest(wrongSecret)),
      ).rejects.toBeInstanceOf(RateLimitedError);
    }
    expect(mocks.apiKeyFindMany).toHaveBeenCalledTimes(30);
    mocks.apiKeyFindMany.mockClear();

    await expect(
      authenticateRequest(bearerRequest(wrongSecret)),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(mocks.apiKeyFindMany).not.toHaveBeenCalled();
  });

  it("counts malformed and oversized bearer keys toward the failed-attempt limit without database work", async () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      await expect(
        authenticateRequest(bearerRequest("short")),
      ).resolves.toBeNull();
    }
    await expect(
      authenticateRequest(bearerRequest("short")),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(mocks.apiKeyFindMany).not.toHaveBeenCalled();

    resetRateLimitStore();
    const oversized = `mrk_abcd1234.${"a".repeat(300)}`;
    await expect(
      authenticateRequest(bearerRequest(oversized)),
    ).resolves.toBeNull();
    expect(mocks.apiKeyFindMany).not.toHaveBeenCalled();
  });

  it("counts malformed non-Bearer authorization headers without API lookups", async () => {
    const malformedRequest = () =>
      new Request("http://localhost/api/v1/vendors", {
        headers: { authorization: "Basic dXNlcjpwYXNz" },
      });
    mocks.appSettingFindUnique.mockClear();
    for (let attempt = 0; attempt < 30; attempt++) {
      await expect(authenticateRequest(malformedRequest())).resolves.toBeNull();
    }
    await expect(
      authenticateRequest(malformedRequest()),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(mocks.apiKeyFindMany).not.toHaveBeenCalled();
    expect(mocks.appSettingFindUnique).not.toHaveBeenCalled();
  });

  it("allows a valid key's custom limit above the failed-attempt ceiling", async () => {
    mocks.apiKeyFindMany.mockResolvedValue([apiKey({ rateLimitPerMin: 100 })]);
    for (let request = 0; request < 40; request++) {
      await expect(
        authenticateRequest(bearerRequest()),
      ).resolves.not.toBeNull();
    }
  });

  it("keeps valid cached keys working after uncached prefixes fill the per-IP failure bucket", async () => {
    mocks.apiKeyFindMany.mockResolvedValue([apiKey({ rateLimitPerMin: 100 })]);
    await expect(authenticateRequest(bearerRequest())).resolves.toMatchObject({
      method: "apikey",
      apiKeyId: "key-1",
    });
    mocks.apiKeyFindMany.mockResolvedValue([]);
    for (let index = 0; index < 30; index++) {
      const prefix = `mrk_${index.toString(16).padStart(8, "0")}`;
      const key = `${prefix}.${"c".repeat(48)}`;
      await expect(authenticateRequest(bearerRequest(key))).resolves.toBeNull();
    }

    mocks.apiKeyFindMany.mockResolvedValue([apiKey({ rateLimitPerMin: 100 })]);
    await expect(authenticateRequest(bearerRequest())).resolves.toMatchObject({
      method: "apikey",
      apiKeyId: "key-1",
    });
  });

  it("refreshes a cached key limit after the cache entry expires", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    try {
      mocks.apiKeyFindMany.mockResolvedValue([apiKey({ rateLimitPerMin: 1 })]);
      await expect(authenticateRequest(bearerRequest())).resolves.toMatchObject(
        { apiKeyId: "key-1" },
      );
      mocks.apiKeyFindMany.mockResolvedValue([
        apiKey({ rateLimitPerMin: 100 }),
      ]);
      await expect(authenticateRequest(bearerRequest())).rejects.toBeInstanceOf(
        RateLimitedError,
      );
      vi.advanceTimersByTime(API_KEY_RATE_LIMIT_CACHE_TTL_MS + 1);
      await expect(authenticateRequest(bearerRequest())).resolves.toMatchObject(
        { apiKeyId: "key-1" },
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("bounds the per-key limit cache and evicts the oldest entries", async () => {
    const total = API_KEY_RATE_LIMIT_CACHE_MAX_ENTRIES + 5;
    for (let index = 0; index < total; index += 1) {
      const prefix = `mrk_${index.toString(16).padStart(8, "0")}`;
      const key = `${prefix}.${"a".repeat(48)}`;
      mocks.apiKeyFindMany.mockResolvedValueOnce([
        apiKey({
          id: `key-${index}`,
          keyHash: key,
          keyPrefix: prefix,
        }),
      ]);
      await expect(
        authenticateRequest(bearerRequest(key)),
      ).resolves.toMatchObject({ apiKeyId: `key-${index}` });
    }
    expect(getApiKeyRateLimitCacheSize()).toBe(
      API_KEY_RATE_LIMIT_CACHE_MAX_ENTRIES,
    );
  });
});
