import { PERMISSIONS, hasPermission, type Permission } from "@/lib/permissions";

type AuditEntityLink = {
  permission: Permission;
  href: (entityId: string) => string;
};

const AUDIT_ENTITY_LINKS: Record<string, AuditEntityLink> = {
  Vendor: {
    permission: PERMISSIONS.VENDORS_VIEW,
    href: (entityId) => `/vendors/${entityId}`,
  },
  Assessment: {
    permission: PERMISSIONS.ASSESSMENTS_VIEW,
    href: (entityId) => `/assessments/${entityId}`,
  },
  Template: {
    permission: PERMISSIONS.TEMPLATES_VIEW,
    href: (entityId) => `/templates/${entityId}`,
  },
  Framework: {
    permission: PERMISSIONS.FRAMEWORKS_VIEW,
    href: (entityId) => `/frameworks/${entityId}`,
  },
  User: {
    permission: PERMISSIONS.USERS_MANAGE,
    href: () => "/admin/users",
  },
  Role: {
    permission: PERMISSIONS.ROLES_MANAGE,
    href: () => "/admin/roles",
  },
  ApiKey: {
    permission: PERMISSIONS.API_MANAGE,
    href: () => "/admin/api",
  },
  Webhook: {
    permission: PERMISSIONS.WEBHOOKS_MANAGE,
    href: () => "/admin/webhooks",
  },
  NotificationLog: {
    permission: PERMISSIONS.SETTINGS_MANAGE,
    href: () => "/admin/email-tracking",
  },
  TrustCenter: {
    permission: PERMISSIONS.TRUSTCENTER_MANAGE,
    href: () => "/trust-center",
  },
  Control: {
    permission: PERMISSIONS.FRAMEWORKS_VIEW,
    href: () => "/frameworks",
  },
  CustomerResponsibilityAction: {
    permission: PERMISSIONS.ASSESSMENTS_VIEW,
    href: () => "/risk-register",
  },
};

export function auditEntityLink(
  entityType: string,
  entityId: string,
  permissions: readonly string[],
): string | null {
  const link = AUDIT_ENTITY_LINKS[entityType];
  if (!link || !hasPermission(permissions, link.permission)) {
    return null;
  }
  return link.href(entityId);
}
