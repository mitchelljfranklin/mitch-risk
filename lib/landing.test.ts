import { describe, expect, it } from "vitest";

import { resolveLandingPath } from "@/lib/landing";
import { PERMISSIONS } from "@/lib/permissions";

describe("resolveLandingPath", () => {
  it("prefers the dashboard when the vendor portfolio is visible", () => {
    expect(resolveLandingPath([PERMISSIONS.VENDORS_VIEW])).toBe("/dashboard");
  });

  it("falls through to the first accessible workspace page", () => {
    expect(resolveLandingPath([PERMISSIONS.ASSESSMENTS_VIEW])).toBe(
      "/assessments",
    );
    expect(resolveLandingPath([PERMISSIONS.FRAMEWORKS_VIEW])).toBe(
      "/frameworks",
    );
    expect(resolveLandingPath([PERMISSIONS.TEMPLATES_VIEW])).toBe("/templates");
    expect(resolveLandingPath([PERMISSIONS.ASSESSMENTS_CREATE])).toBe(
      "/self-assessment",
    );
  });

  it("sends admin-only roles to their first accessible admin section", () => {
    expect(
      resolveLandingPath([PERMISSIONS.AUDIT_VIEW, PERMISSIONS.PROFILE_VIEW]),
    ).toBe("/admin/audit");
  });

  it("falls back to the profile when there is no workspace or admin access", () => {
    expect(resolveLandingPath([PERMISSIONS.PROFILE_VIEW])).toBe("/profile");
  });

  it("never returns a page the role cannot access", () => {
    expect(resolveLandingPath([])).toBe("/no-access");
    expect(resolveLandingPath([PERMISSIONS.WEBHOOKS_MANAGE])).toBe(
      "/no-access",
    );
  });

  it("keeps dashboard access when another permission is also present", () => {
    expect(
      resolveLandingPath([PERMISSIONS.VENDORS_VIEW, PERMISSIONS.AUDIT_VIEW]),
    ).toBe("/dashboard");
  });
});
