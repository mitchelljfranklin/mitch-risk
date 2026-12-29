import { describe, expect, it } from "vitest";

import {
  normalizeApiKeyAllowedIps,
  parseApiKeyExpiry,
  parseApiKeyRateLimit,
  resolveApiKeyPermissions,
} from "@/lib/api-key-policy";
import { PERMISSIONS } from "@/lib/permissions";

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
    for (const invalid of ["0", "-5", "1.5", "abc", "01"]) {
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
