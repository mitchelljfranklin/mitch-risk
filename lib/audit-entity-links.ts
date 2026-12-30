import { PERMISSIONS, hasPermission, type Permission } from "@/lib/permissions";

type AuditEntityLink = {
  permissions: readonly Permission[];
  href: (entityId: string) => string;
};

const AUDIT_ENTITY_LINKS: Record<string, AuditEntityLink> = {
  Vendor: {
    permissions: [PERMISSIONS.VENDORS_VIEW],
    href: (entityId) => `/vendors/${entityId}`,
  },
  Assessment: {
    permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
    href: (entityId) => `/assessments/${entityId}`,
  },
  Template: {
    permissions: [PERMISSIONS.TEMPLATES_VIEW],
    href: (entityId) => `/templates/${entityId}`,
  },
  Framework: {
    permissions: [PERMISSIONS.FRAMEWORKS_VIEW],
    href: (entityId) => `/frameworks/${entityId}`,
  },
  User: {
    permissions: [PERMISSIONS.USERS_MANAGE],
    href: () => "/admin/users",
  },
  Role: {
    permissions: [PERMISSIONS.ROLES_MANAGE],
    href: () => "/admin/roles",
  },
  ApiKey: {
    permissions: [PERMISSIONS.API_MANAGE],
    href: () => "/admin/api",
  },
  Webhook: {
    permissions: [
      PERMISSIONS.WEBHOOKS_MANAGE,
      PERMISSIONS.VENDORS_VIEW,
      PERMISSIONS.ASSESSMENTS_VIEW,
    ],
    href: () => "/admin/webhooks",
  },
  NotificationLog: {
    permissions: [PERMISSIONS.SETTINGS_MANAGE],
    href: () => "/admin/email-tracking",
  },
  TrustCenter: {
    permissions: [PERMISSIONS.TRUSTCENTER_MANAGE],
    href: () => "/trust-center",
  },
  Control: {
    permissions: [PERMISSIONS.FRAMEWORKS_VIEW],
    href: () => "/frameworks",
  },
  CustomerResponsibilityAction: {
    permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
    href: () => "/risk-register",
  },
};

export function auditEntityLink(
  entityType: string,
  entityId: string,
  permissions: readonly string[],
): string | null {
  const link = AUDIT_ENTITY_LINKS[entityType];
  if (
    !link ||
    !link.permissions.every((permission) =>
      hasPermission(permissions, permission),
    )
  ) {
    return null;
  }
  return link.href(entityId);
}
