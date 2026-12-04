import { describe, expect, it } from "vitest";

import { resolveApiKeyPermissions } from "@/lib/api-key-policy";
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
