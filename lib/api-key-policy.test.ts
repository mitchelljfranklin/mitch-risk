import { describe, expect, it } from "vitest";

import {
  canManageApiKey,
  normalizeApiKeyAllowedIps,
  parseApiKeyExpiry,
  parseApiKeyRateLimit,
  resolveApiKeyPermissions,
} from "@/lib/api-key-policy";
import { ALL_PERMISSIONS, PERMISSIONS } from "@/lib/permissions";

describe("canManageApiKey", () => {
  it("allows keys whose stored permissions and creator role are within the actor's permissions", () => {
    const actorPermissions = [PERMISSIONS.API_MANAGE, PERMISSIONS.VENDORS_VIEW];
    expect(
      canManageApiKey({
        actorPermissions,
        key: {
          permissions: [PERMISSIONS.VENDORS_VIEW],
          creator: { role: { permissions: actorPermissions } },
        },
      }),
    ).toBe(true);
  });

  it("rejects keys with stored permissions beyond the actor's permissions", () => {
    expect(
      canManageApiKey({
        actorPermissions: [PERMISSIONS.API_MANAGE],
        key: {
          permissions: [PERMISSIONS.VENDORS_VIEW],
          creator: { role: { permissions: [PERMISSIONS.API_MANAGE] } },
        },
      }),
    ).toBe(false);
  });

  it("rejects keys created by a role with permissions beyond the actor's permissions", () => {
    expect(
      canManageApiKey({
        actorPermissions: [PERMISSIONS.API_MANAGE],
        key: {
          permissions: [],
          creator: {
            role: {
              permissions: [PERMISSIONS.API_MANAGE, PERMISSIONS.VENDORS_VIEW],
            },
          },
        },
      }),
    ).toBe(false);
  });

  it("rejects keys with a deleted creator unless the actor holds the full permission catalog", () => {
    expect(
      canManageApiKey({
        actorPermissions: [PERMISSIONS.API_MANAGE],
        key: { permissions: [], creator: null },
      }),
    ).toBe(false);
    expect(
      canManageApiKey({
        actorPermissions: ALL_PERMISSIONS,
        key: { permissions: [], creator: null },
      }),
    ).toBe(true);
  });

  it("allows full-catalog actors to manage keys from any creator", () => {
    expect(
      canManageApiKey({
        actorPermissions: ALL_PERMISSIONS,
        key: {
          permissions: [PERMISSIONS.AUDIT_VIEW],
          creator: { role: { permissions: ALL_PERMISSIONS } },
        },
      }),
    ).toBe(true);
  });
});

describe("resolveApiKeyPermissions", () => {
  it("allows a requested subset of the actor's permissions", () => {
    expect(
      resolveApiKeyPermissions({
        requestedPermissions: [PERMISSIONS.VENDORS_VIEW],
        fullAccess: false,
        actorPermissions: [PERMISSIONS.API_MANAGE, PERMISSIONS.VENDORS_VIEW],
      }),
    ).toEqual({ ok: true, permissions: [PERMISSIONS.VENDORS_VIEW] });
  });

  it("rejects a requested permission the actor does not hold", () => {
    expect(
      resolveApiKeyPermissions({
        requestedPermissions: [PERMISSIONS.AUDIT_VIEW],
        fullAccess: false,
        actorPermissions: [PERMISSIONS.API_MANAGE],
      }),
    ).toEqual({ ok: false });
  });

  it("rejects an empty selection without full access", () => {
    expect(
      resolveApiKeyPermissions({
        requestedPermissions: [],
        fullAccess: false,
        actorPermissions: [PERMISSIONS.API_MANAGE],
      }),
    ).toEqual({ ok: false });
  });

  it("expands full access to exactly the actor's permissions", () => {
    expect(
      resolveApiKeyPermissions({
        requestedPermissions: [],
        fullAccess: true,
        actorPermissions: [PERMISSIONS.API_MANAGE, PERMISSIONS.VENDORS_VIEW],
      }),
    ).toEqual({
      ok: true,
      permissions: [PERMISSIONS.API_MANAGE, PERMISSIONS.VENDORS_VIEW],
    });
  });

  it("never expands full access beyond the actor's permissions", () => {
    const result = resolveApiKeyPermissions({
      requestedPermissions: [],
      fullAccess: true,
      actorPermissions: [PERMISSIONS.API_MANAGE],
    });
    expect(result).toEqual({
      ok: true,
      permissions: [PERMISSIONS.API_MANAGE],
    });
  });
});

describe("API key option validation", () => {
  it("accepts comma-separated valid IPs and normalizes to newlines", () => {
    expect(
      normalizeApiKeyAllowedIps("192.168.1.0/24, 203.0.113.10\n2001:db8::1"),
    ).toEqual({
      ok: true,
      allowedIps: "192.168.1.0/24\n203.0.113.10\n2001:db8::1",
    });
  });

  it("rejects malformed IP allowlist entries", () => {
    expect(normalizeApiKeyAllowedIps("not-an-ip")).toEqual({ ok: false });
    expect(normalizeApiKeyAllowedIps("10.0.0.0/33")).toEqual({ ok: false });
  });

  it("accepts only positive integer rate limits", () => {
    expect(parseApiKeyRateLimit("")).toEqual({
      ok: true,
      rateLimitPerMin: null,
    });
    expect(parseApiKeyRateLimit("60")).toEqual({
      ok: true,
      rateLimitPerMin: 60,
    });
    expect(parseApiKeyRateLimit("2147483647")).toEqual({
      ok: true,
      rateLimitPerMin: 2_147_483_647,
    });
    for (const invalid of ["0", "-5", "1.5", "abc", "01", "2147483648"]) {
      expect(parseApiKeyRateLimit(invalid)).toEqual({ ok: false });
    }
  });

  it("accepts only the offered expiry choices", () => {
    expect(parseApiKeyExpiry("30")).toEqual({ ok: true, days: 30 });
    expect(parseApiKeyExpiry("90")).toEqual({ ok: true, days: 90 });
    expect(parseApiKeyExpiry("180")).toEqual({ ok: true, days: 180 });
    expect(parseApiKeyExpiry("365")).toEqual({ ok: true, days: 365 });
    expect(parseApiKeyExpiry("permanent")).toEqual({ ok: true, days: null });
    for (const invalid of ["", "0", "-30", "999999999", "45", "30d", "abc"]) {
      expect(parseApiKeyExpiry(invalid)).toEqual({ ok: false });
    }
  });
});
