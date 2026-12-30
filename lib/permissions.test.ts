import { describe, expect, it } from "vitest";

import {
  ALL_PERMISSIONS,
  PERMISSIONS,
  PERMISSION_GROUPS,
  SYSTEM_ROLE_DEFINITIONS,
  SYSTEM_ROLE_NAMES,
  arePermissionsSubset,
  countValidPermissions,
  findNewPermissionKeys,
  hasPermission,
  isValidPermission,
  summarizeRolePermissions,
  systemRolePermissionAdditions,
} from "@/lib/permissions";

describe("permission catalog", () => {
  it("has unique permission keys", () => {
    const unique = new Set(ALL_PERMISSIONS);
    expect(unique.size).toBe(ALL_PERMISSIONS.length);
  });

  it("lists every catalog permission in exactly one group", () => {
    const grouped = PERMISSION_GROUPS.flatMap((group) =>
      group.permissions.map((permission) => permission.key),
    );
    expect(new Set(grouped).size).toBe(grouped.length);
    expect([...grouped].sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  it("validates known and unknown permission keys", () => {
    expect(isValidPermission(PERMISSIONS.VENDORS_VIEW)).toBe(true);
    expect(isValidPermission(PERMISSIONS.SECURITY_MANAGE)).toBe(true);
    expect(isValidPermission("vendors:teleport")).toBe(false);
  });

  it("keeps security management distinct from general settings", () => {
    expect(PERMISSIONS.SECURITY_MANAGE).not.toBe(PERMISSIONS.SETTINGS_MANAGE);
  });
});

describe("system role defaults", () => {
  function rolePermissions(name: string): readonly string[] {
    const role = SYSTEM_ROLE_DEFINITIONS.find(
      (definition) => definition.name === name,
    );
    if (!role) throw new Error(`missing role ${name}`);
    return role.permissions;
  }

  it("grants Admin every permission", () => {
    expect([...rolePermissions(SYSTEM_ROLE_NAMES.ADMIN)].sort()).toEqual(
      [...ALL_PERMISSIONS].sort(),
    );
  });

  it("grants Viewer only view permissions", () => {
    const viewer = rolePermissions(SYSTEM_ROLE_NAMES.VIEWER);
    expect(viewer.length).toBeGreaterThan(0);
    for (const permission of viewer) {
      expect(permission.endsWith(":view")).toBe(true);
    }
    expect(viewer).not.toContain(PERMISSIONS.SETTINGS_MANAGE);
    expect(viewer).not.toContain(PERMISSIONS.SECURITY_MANAGE);
  });

  it("grants Reviewer write and review but not administration", () => {
    const reviewer = rolePermissions(SYSTEM_ROLE_NAMES.REVIEWER);
    expect(reviewer).toContain(PERMISSIONS.VENDORS_CREATE);
    expect(reviewer).toContain(PERMISSIONS.ASSESSMENTS_REVIEW);
    expect(reviewer).toContain(PERMISSIONS.TEMPLATES_EDIT);
    expect(reviewer).not.toContain(PERMISSIONS.USERS_MANAGE);
    expect(reviewer).not.toContain(PERMISSIONS.ROLES_MANAGE);
    expect(reviewer).not.toContain(PERMISSIONS.SETTINGS_MANAGE);
    expect(reviewer).not.toContain(PERMISSIONS.SECURITY_MANAGE);
  });
});

describe("permission helpers", () => {
  const permissions = [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW];

  it("hasPermission checks membership", () => {
    expect(hasPermission(permissions, PERMISSIONS.VENDORS_VIEW)).toBe(true);
    expect(hasPermission(permissions, PERMISSIONS.VENDORS_DELETE)).toBe(false);
  });

  it("arePermissionsSubset rejects any permission outside the allowed set", () => {
    expect(
      arePermissionsSubset(
        [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW],
        [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW],
      ),
    ).toBe(true);
    expect(
      arePermissionsSubset(
        [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.USERS_MANAGE],
        [PERMISSIONS.VENDORS_VIEW],
      ),
    ).toBe(false);
  });

  it("countValidPermissions ignores unknown keys", () => {
    expect(
      countValidPermissions([PERMISSIONS.VENDORS_VIEW, "vendors:teleport"]),
    ).toBe(1);
  });

  it("computes new permission keys and additive system-role additions", () => {
    const knownAdminPermissions = ALL_PERMISSIONS.filter(
      (permission) => permission !== PERMISSIONS.TRUSTCENTER_MANAGE,
    );
    const newKeys = findNewPermissionKeys(knownAdminPermissions);
    expect(newKeys).toEqual([PERMISSIONS.TRUSTCENTER_MANAGE]);

    const additions = systemRolePermissionAdditions(
      [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.TRUSTCENTER_MANAGE],
      newKeys,
    );
    expect(additions).toEqual([PERMISSIONS.TRUSTCENTER_MANAGE]);
  });
});

describe("summarizeRolePermissions", () => {
  it("reports none/partial/full coverage per group", () => {
    const summary = summarizeRolePermissions([
      PERMISSIONS.VENDORS_VIEW,
      PERMISSIONS.VENDORS_CREATE,
      PERMISSIONS.VENDORS_EDIT,
      PERMISSIONS.VENDORS_DELETE,
      PERMISSIONS.ASSESSMENTS_VIEW,
    ]);
    const vendors = summary.find((group) => group.resource === "vendors");
    const assessments = summary.find(
      (group) => group.resource === "assessments",
    );
    const templates = summary.find((group) => group.resource === "templates");

    expect(vendors?.coverage).toBe("full");
    expect(assessments?.coverage).toBe("partial");
    expect(assessments?.granted).toBe(1);
    expect(templates?.coverage).toBe("none");
  });

  it("marks every group full for the Admin permission set", () => {
    const summary = summarizeRolePermissions([...ALL_PERMISSIONS]);
    expect(summary.every((group) => group.coverage === "full")).toBe(true);
  });
});
