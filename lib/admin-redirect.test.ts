import { describe, expect, it } from "vitest";

import {
  SETTINGS_TAB_REDIRECTS,
  buildSettingsRedirectHref,
  resolveSettingsTabHref,
} from "@/lib/admin-redirect";
import { ALL_ADMIN_SECTIONS } from "@/lib/admin-nav";

describe("settings tab redirect map", () => {
  it("maps every old tab slug to an existing admin section", () => {
    const adminHrefs = new Set(
      ALL_ADMIN_SECTIONS.map((section) => section.href),
    );
    for (const [tab, href] of Object.entries(SETTINGS_TAB_REDIRECTS)) {
      if (tab === "trust-center") {
        expect(href).toBe("/trust-center?tab=settings");
        continue;
      }
      expect(adminHrefs.has(href), `tab "${tab}" targets missing ${href}`).toBe(
        true,
      );
    }
  });

  it("covers all 16 former tab slugs", () => {
    expect(Object.keys(SETTINGS_TAB_REDIRECTS).sort()).toEqual(
      [
        "api",
        "appearance",
        "audit",
        "email",
        "email-tracking",
        "general",
        "health",
        "limits",
        "roles",
        "scheduling",
        "scoring",
        "sso",
        "storage",
        "trust-center",
        "users",
        "webhooks",
      ].sort(),
    );
  });

  it("maps the grab-bag tabs to their closest new homes", () => {
    expect(resolveSettingsTabHref("limits")).toBe("/admin/rate-limits");
    expect(resolveSettingsTabHref("sso")).toBe("/admin/sign-in");
  });

  it("returns null for unknown or missing tabs", () => {
    expect(resolveSettingsTabHref(undefined)).toBeNull();
    expect(resolveSettingsTabHref("nonexistent")).toBeNull();
    expect(resolveSettingsTabHref("")).toBeNull();
  });
});

describe("buildSettingsRedirectHref", () => {
  it("merges forwarded params with the trust center tab query", () => {
    expect(
      buildSettingsRedirectHref("trust-center", {
        tab: "trust-center",
        asset: "policies",
        page: "2",
      }),
    ).toBe("/trust-center?tab=settings&asset=policies&page=2");
  });

  it("forwards params to admin sections and the admin fallback", () => {
    expect(
      buildSettingsRedirectHref("email", {
        recipient: "security@example.test",
        page: "3",
      }),
    ).toBe("/admin/email?recipient=security%40example.test&page=3");
    expect(buildSettingsRedirectHref("unknown", { status: "failed" })).toBe(
      "/admin?status=failed",
    );
    expect(buildSettingsRedirectHref(undefined, {})).toBe("/admin");
  });

  it("omits empty and undefined params and never forwards the legacy tab", () => {
    expect(
      buildSettingsRedirectHref("trust-center", {
        tab: "email",
        empty: "",
        missing: undefined,
      }),
    ).toBe("/trust-center?tab=settings");
    expect(buildSettingsRedirectHref("scheduling", {})).toBe(
      "/admin/scheduling",
    );
  });
});
