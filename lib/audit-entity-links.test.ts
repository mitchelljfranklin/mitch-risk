import { describe, expect, it } from "vitest";

import { auditEntityLink } from "@/lib/audit-entity-links";
import { PERMISSIONS } from "@/lib/permissions";

describe("auditEntityLink", () => {
  it("returns null without the required view or management permission", () => {
    expect(auditEntityLink("Vendor", "vendor-1", [])).toBeNull();
    expect(auditEntityLink("Vendor", "vendor-1", ["audit:view"])).toBeNull();
    expect(
      auditEntityLink("User", "user-1", [PERMISSIONS.AUDIT_VIEW]),
    ).toBeNull();
    expect(auditEntityLink("Unknown", "id-1", ["users:manage"])).toBeNull();
  });

  it("builds entity links when the caller has the matching permission", () => {
    expect(
      auditEntityLink("Vendor", "vendor-1", [PERMISSIONS.VENDORS_VIEW]),
    ).toBe("/vendors/vendor-1");
    expect(
      auditEntityLink("Assessment", "assessment-1", [
        PERMISSIONS.ASSESSMENTS_VIEW,
      ]),
    ).toBe("/assessments/assessment-1");
    expect(
      auditEntityLink("Template", "template-1", [PERMISSIONS.TEMPLATES_VIEW]),
    ).toBe("/templates/template-1");
    expect(
      auditEntityLink("Framework", "framework-1", [
        PERMISSIONS.FRAMEWORKS_VIEW,
      ]),
    ).toBe("/frameworks/framework-1");
    expect(
      auditEntityLink("Control", "control-1", [PERMISSIONS.FRAMEWORKS_VIEW]),
    ).toBe("/frameworks");
    expect(auditEntityLink("User", "user-1", [PERMISSIONS.USERS_MANAGE])).toBe(
      "/admin/users",
    );
    expect(auditEntityLink("Role", "role-1", [PERMISSIONS.ROLES_MANAGE])).toBe(
      "/admin/roles",
    );
    expect(auditEntityLink("ApiKey", "key-1", [PERMISSIONS.API_MANAGE])).toBe(
      "/admin/api",
    );
    expect(
      auditEntityLink("Webhook", "webhook-1", [
        PERMISSIONS.WEBHOOKS_MANAGE,
        PERMISSIONS.VENDORS_VIEW,
        PERMISSIONS.ASSESSMENTS_VIEW,
      ]),
    ).toBe("/admin/webhooks");
    expect(
      auditEntityLink("NotificationLog", "log-1", [
        PERMISSIONS.SETTINGS_MANAGE,
      ]),
    ).toBe("/admin/email-tracking");
    expect(
      auditEntityLink("TrustCenter", "entry-1", [
        PERMISSIONS.TRUSTCENTER_MANAGE,
      ]),
    ).toBe("/trust-center");
    expect(
      auditEntityLink("CustomerResponsibilityAction", "action-1", [
        PERMISSIONS.ASSESSMENTS_VIEW,
      ]),
    ).toBe("/risk-register");
  });

  it("does not treat a management permission as a view permission", () => {
    expect(
      auditEntityLink("Vendor", "vendor-1", [PERMISSIONS.VENDORS_EDIT]),
    ).toBeNull();
    expect(
      auditEntityLink("User", "user-1", [PERMISSIONS.SETTINGS_MANAGE]),
    ).toBeNull();
    expect(
      auditEntityLink("Webhook", "webhook-1", [PERMISSIONS.WEBHOOKS_MANAGE]),
    ).toBeNull();
    expect(
      auditEntityLink("Webhook", "webhook-1", [
        PERMISSIONS.WEBHOOKS_MANAGE,
        PERMISSIONS.VENDORS_VIEW,
      ]),
    ).toBeNull();
    expect(
      auditEntityLink("Webhook", "webhook-1", [
        PERMISSIONS.WEBHOOKS_MANAGE,
        PERMISSIONS.ASSESSMENTS_VIEW,
      ]),
    ).toBeNull();
  });
});
