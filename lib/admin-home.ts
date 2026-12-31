import { PERMISSIONS, type Permission, hasPermission } from "@/lib/permissions";
import {
  EMAIL_TEMPLATE_DEFINITIONS,
  getEmailTemplateDefaults,
} from "@/lib/settings/email-templates";
import { type EmailTemplateSettings } from "@/lib/settings/schema";

export function countCustomisedEmailTemplates(
  templates: EmailTemplateSettings,
): number {
  const defaults = getEmailTemplateDefaults();
  return EMAIL_TEMPLATE_DEFINITIONS.filter(
    (definition) =>
      templates[definition.subjectField] !==
        defaults[definition.subjectField] ||
      templates[definition.bodyField] !== defaults[definition.bodyField],
  ).length;
}

export type SetupChecklistId =
  "organization" | "branding" | "smtp" | "api" | "webhooks" | "trustCenter";

export type SetupChecklistItem = {
  id: SetupChecklistId;
  done: boolean;
  href: string;
  permissions: readonly Permission[];
};

export type SetupChecklistInput = {
  organizationName: string;
  supportEmail: string;
  logoUploaded: boolean;
  smtpConfigured: boolean;
  apiEnabled: boolean;
  activeApiKeyCount: number;
  enabledWebhookCount: number;
  trustCenterEnabled: boolean;
};

export function buildSetupChecklist(
  input: SetupChecklistInput,
): SetupChecklistItem[] {
  return [
    {
      id: "organization",
      done:
        input.organizationName.trim().length > 0 &&
        input.supportEmail.trim().length > 0,
      href: "/admin/general",
      permissions: [PERMISSIONS.SETTINGS_MANAGE],
    },
    {
      id: "branding",
      done: input.logoUploaded,
      href: "/admin/appearance",
      permissions: [PERMISSIONS.SETTINGS_MANAGE],
    },
    {
      id: "smtp",
      done: input.smtpConfigured,
      href: "/admin/email",
      permissions: [PERMISSIONS.SECURITY_MANAGE],
    },
    {
      id: "api",
      done: input.apiEnabled && input.activeApiKeyCount > 0,
      href: "/admin/api",
      permissions: [PERMISSIONS.API_MANAGE],
    },
    {
      id: "webhooks",
      done: input.enabledWebhookCount > 0,
      href: "/admin/webhooks",
      permissions: [
        PERMISSIONS.WEBHOOKS_MANAGE,
        PERMISSIONS.VENDORS_VIEW,
        PERMISSIONS.ASSESSMENTS_VIEW,
      ],
    },
    {
      id: "trustCenter",
      done: input.trustCenterEnabled,
      href: "/trust-center",
      permissions: [PERMISSIONS.TRUSTCENTER_MANAGE],
    },
  ];
}

export function canAccessSetupChecklistItem(
  permissions: readonly string[],
  item: SetupChecklistItem,
): boolean {
  return item.permissions.every((permission) =>
    hasPermission(permissions, permission),
  );
}
