import { describe, expect, it } from "vitest";

import {
  buildSetupChecklist,
  canAccessSetupChecklistItem,
  countCustomisedEmailTemplates,
  type SetupChecklistInput,
} from "@/lib/admin-home";
import { ALL_PERMISSIONS, PERMISSIONS } from "@/lib/permissions";
import { getEmailTemplateDefaults } from "@/lib/settings/email-templates";

const COMPLETE: SetupChecklistInput = {
  organizationName: "Acme Risk",
  supportEmail: "support@acme.test",
  logoUploaded: true,
  smtpConfigured: true,
  apiEnabled: true,
  activeApiKeyCount: 2,
  enabledWebhookCount: 1,
  trustCenterEnabled: true,
};

function doneMap(input: SetupChecklistInput): Record<string, boolean> {
  return Object.fromEntries(
    buildSetupChecklist(input).map((item) => [item.id, item.done]),
  );
}

describe("buildSetupChecklist", () => {
  it("marks every item done when all setup inputs are present", () => {
    expect(Object.values(doneMap(COMPLETE)).every(Boolean)).toBe(true);
    expect(buildSetupChecklist(COMPLETE)).toHaveLength(6);
  });

  it("marks missing organization details, logo, SMTP, API, webhooks and trust center", () => {
    const done = doneMap({
      ...COMPLETE,
      supportEmail: " ",
      logoUploaded: false,
      smtpConfigured: false,
      apiEnabled: false,
      activeApiKeyCount: 0,
      enabledWebhookCount: 0,
      trustCenterEnabled: false,
    });
    expect(done).toEqual({
      organization: false,
      branding: false,
      smtp: false,
      api: false,
      webhooks: false,
      trustCenter: false,
    });
  });

  it("requires both API access enabled and an active key", () => {
    expect(
      doneMap({ ...COMPLETE, apiEnabled: true, activeApiKeyCount: 0 }).api,
    ).toBe(false);
    expect(
      doneMap({ ...COMPLETE, apiEnabled: false, activeApiKeyCount: 2 }).api,
    ).toBe(false);
  });

  it("links each item to its setup location", () => {
    const hrefs = Object.fromEntries(
      buildSetupChecklist(COMPLETE).map((item) => [item.id, item.href]),
    );
    expect(hrefs).toEqual({
      organization: "/admin/general",
      branding: "/admin/appearance",
      smtp: "/admin/email",
      api: "/admin/api",
      webhooks: "/admin/webhooks",
      trustCenter: "/trust-center",
    });
  });
});

describe("countCustomisedEmailTemplates", () => {
  it("returns zero when every template matches the built-in defaults", () => {
    expect(countCustomisedEmailTemplates(getEmailTemplateDefaults())).toBe(0);
  });

  it("counts a template once when either its subject or body is customised", () => {
    const templates = {
      ...getEmailTemplateDefaults(),
      inviteSubject: "Custom subject",
      inviteBody: "Custom body",
      reminderSubject: "Custom reminder",
      clarificationBody: "Custom clarification body",
    };
    expect(countCustomisedEmailTemplates(templates)).toBe(3);
  });
});

describe("canAccessSetupChecklistItem", () => {
  const items = buildSetupChecklist(COMPLETE);

  function visibleIds(permissions: string[]): string[] {
    return items
      .filter((item) => canAccessSetupChecklistItem(permissions, item))
      .map((item) => item.id);
  }

  it("shows every item to a role with the full permission set", () => {
    expect(visibleIds([...ALL_PERMISSIONS])).toHaveLength(items.length);
  });

  it("shows settings-only roles only the workspace setup items", () => {
    expect(visibleIds([PERMISSIONS.SETTINGS_MANAGE])).toEqual([
      "organization",
      "branding",
    ]);
  });

  it("hides webhooks from a role without vendor and assessment read access", () => {
    expect(visibleIds([PERMISSIONS.WEBHOOKS_MANAGE])).not.toContain("webhooks");
    expect(
      visibleIds([
        PERMISSIONS.WEBHOOKS_MANAGE,
        PERMISSIONS.VENDORS_VIEW,
        PERMISSIONS.ASSESSMENTS_VIEW,
      ]),
    ).toContain("webhooks");
  });

  it("gates SMTP on security management and the trust center on trust center access", () => {
    expect(visibleIds([PERMISSIONS.SECURITY_MANAGE])).toEqual(["smtp"]);
    expect(visibleIds([PERMISSIONS.TRUSTCENTER_MANAGE])).toEqual([
      "trustCenter",
    ]);
  });
});
