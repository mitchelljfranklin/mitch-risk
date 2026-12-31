import { describe, expect, it } from "vitest";

import { hasWorkspaceLandingPage, resolveLandingPath } from "@/lib/landing";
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
      "/no-access",
    );
    expect(
      resolveLandingPath([
        PERMISSIONS.ASSESSMENTS_CREATE,
        PERMISSIONS.ASSESSMENTS_EDIT,
      ]),
    ).toBe("/self-assessment");
  });

  it("sends admin-only roles to the admin home", () => {
    expect(
      resolveLandingPath([PERMISSIONS.AUDIT_VIEW, PERMISSIONS.PROFILE_VIEW]),
    ).toBe("/admin");
    expect(resolveLandingPath([PERMISSIONS.SETTINGS_MANAGE])).toBe("/admin");
    expect(resolveLandingPath([PERMISSIONS.SECURITY_MANAGE])).toBe("/admin");
  });

  it("sends trust-center-only roles to the trust center", () => {
    expect(resolveLandingPath([PERMISSIONS.TRUSTCENTER_MANAGE])).toBe(
      "/trust-center",
    );
    expect(
      resolveLandingPath([
        PERMISSIONS.TRUSTCENTER_MANAGE,
        PERMISSIONS.PROFILE_VIEW,
      ]),
    ).toBe("/trust-center");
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

describe("hasWorkspaceLandingPage", () => {
  it("is false for admin-only and profile-only roles", () => {
    expect(hasWorkspaceLandingPage([])).toBe(false);
    expect(
      hasWorkspaceLandingPage([
        PERMISSIONS.AUDIT_VIEW,
        PERMISSIONS.SETTINGS_MANAGE,
        PERMISSIONS.PROFILE_VIEW,
      ]),
    ).toBe(false);
    expect(hasWorkspaceLandingPage([PERMISSIONS.TRUSTCENTER_MANAGE])).toBe(
      false,
    );
  });

  it("is true when any workspace landing route is accessible", () => {
    expect(hasWorkspaceLandingPage([PERMISSIONS.VENDORS_VIEW])).toBe(true);
    expect(hasWorkspaceLandingPage([PERMISSIONS.ASSESSMENTS_VIEW])).toBe(true);
    expect(hasWorkspaceLandingPage([PERMISSIONS.ASSESSMENTS_CREATE])).toBe(
      false,
    );
    expect(
      hasWorkspaceLandingPage([
        PERMISSIONS.ASSESSMENTS_CREATE,
        PERMISSIONS.ASSESSMENTS_EDIT,
      ]),
    ).toBe(true);
    expect(
      hasWorkspaceLandingPage([
        PERMISSIONS.AUDIT_VIEW,
        PERMISSIONS.TEMPLATES_VIEW,
      ]),
    ).toBe(true);
  });
});
