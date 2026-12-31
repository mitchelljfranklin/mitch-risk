import { type Permission, PERMISSIONS, hasPermission } from "@/lib/permissions";

// The admin area's sections and groups, in display order. This is the single
// source of truth for the admin sidebar, the header gear icon's landing
// target, the /admin home directory, and the admin route guard — all must
// agree on which sections exist and who can see them.
//
// Sections carry the same permission keys the old settings tabs enforced.
// A section the user cannot access is hidden, never greyed out.
//
// `key` is the translation key under Shell.admin; `label` remains the English
// fallback for non-sidebar surfaces.

export type AdminSection = {
  key: string;
  label: string;
  href: string;
  permission: Permission;
  additionalPermissions?: Permission[];
  // Extra search terms for the admin home directory (never shown in the UI).
  keywords?: string[];
};

export type AdminSectionGroup = {
  key: string;
  label: string;
  sections: AdminSection[];
};

export const ADMIN_SECTION_GROUPS: readonly AdminSectionGroup[] = [
  {
    key: "workspace",
    label: "Workspace",
    sections: [
      {
        key: "general",
        label: "General",
        href: "/admin/general",
        permission: PERMISSIONS.SETTINGS_MANAGE,
        keywords: [
          "organization",
          "name",
          "support email",
          "language",
          "locale",
        ],
      },
      {
        key: "appearance",
        label: "Appearance",
        href: "/admin/appearance",
        permission: PERMISSIONS.SETTINGS_MANAGE,
        keywords: [
          "branding",
          "logo",
          "colours",
          "colors",
          "radius",
          "page width",
          "theme",
        ],
      },
    ],
  },
  {
    key: "email",
    label: "Email",
    sections: [
      {
        key: "email",
        label: "Email",
        href: "/admin/email",
        permission: PERMISSIONS.SECURITY_MANAGE,
        keywords: ["smtp", "mail server", "from address", "password"],
      },
      {
        key: "templates",
        label: "Templates",
        href: "/admin/templates",
        permission: PERMISSIONS.SECURITY_MANAGE,
        keywords: ["email copy", "subject", "body", "template", "copy"],
      },
      {
        key: "emailTracking",
        label: "Email tracking",
        href: "/admin/email-tracking",
        permission: PERMISSIONS.SETTINGS_MANAGE,
        keywords: ["delivery", "sent", "failed", "outbox", "tracking"],
      },
    ],
  },
  {
    key: "assessments",
    label: "Assessments",
    sections: [
      {
        key: "scoring",
        label: "Scoring",
        href: "/admin/scoring",
        permission: PERMISSIONS.SETTINGS_MANAGE,
        keywords: ["weights", "thresholds", "rag", "score", "rescore"],
      },
      {
        key: "scheduling",
        label: "Scheduling",
        href: "/admin/scheduling",
        permission: PERMISSIONS.SETTINGS_MANAGE,
        keywords: [
          "cron",
          "scheduler",
          "background jobs",
          "retention",
          "board pack",
        ],
      },
    ],
  },
  {
    key: "files",
    label: "Files",
    sections: [
      {
        key: "storage",
        label: "Storage",
        href: "/admin/storage",
        permission: PERMISSIONS.SETTINGS_MANAGE,
        keywords: ["files", "uploads", "s3", "azure", "blob"],
      },
    ],
  },
  {
    key: "accessSecurity",
    label: "Access & security",
    sections: [
      {
        key: "users",
        label: "Users",
        href: "/admin/users",
        permission: PERMISSIONS.USERS_MANAGE,
        keywords: ["staff", "accounts", "passwords", "disable"],
      },
      {
        key: "roles",
        label: "Roles",
        href: "/admin/roles",
        permission: PERMISSIONS.ROLES_MANAGE,
        keywords: ["permissions", "rbac", "access"],
      },
      {
        key: "signIn",
        label: "Sign-in",
        href: "/admin/sign-in",
        permission: PERMISSIONS.SECURITY_MANAGE,
        keywords: ["sso", "login", "security", "rate limits", "break-glass"],
      },
      {
        key: "rateLimits",
        label: "Rate limits",
        href: "/admin/rate-limits",
        permission: PERMISSIONS.SETTINGS_MANAGE,
        keywords: ["throttle", "login attempts", "portal", "api"],
      },
    ],
  },
  {
    key: "integrations",
    label: "Integrations",
    sections: [
      {
        key: "api",
        label: "API",
        href: "/admin/api",
        permission: PERMISSIONS.API_MANAGE,
        keywords: ["keys", "tokens", "rest", "openapi"],
      },
      {
        key: "webhooks",
        label: "Webhooks",
        href: "/admin/webhooks",
        permission: PERMISSIONS.WEBHOOKS_MANAGE,
        additionalPermissions: [
          PERMISSIONS.VENDORS_VIEW,
          PERMISSIONS.ASSESSMENTS_VIEW,
        ],
        keywords: ["events", "endpoints", "outbound"],
      },
    ],
  },
  {
    key: "platform",
    label: "Platform",
    sections: [
      {
        key: "auditLog",
        label: "Audit log",
        href: "/admin/audit",
        permission: PERMISSIONS.AUDIT_VIEW,
        keywords: ["activity", "history", "log", "export"],
      },
      {
        key: "health",
        label: "Health",
        href: "/admin/health",
        permission: PERMISSIONS.SETTINGS_MANAGE,
        keywords: ["status", "database", "storage", "diagnostics", "scheduler"],
      },
    ],
  },
];

export const ALL_ADMIN_SECTIONS: readonly AdminSection[] =
  ADMIN_SECTION_GROUPS.flatMap((group) => group.sections);

export function findAdminSectionByHref(href: string): AdminSection | undefined {
  return ALL_ADMIN_SECTIONS.find((section) => section.href === href);
}

export function canAccessAdminSection(
  permissions: readonly string[],
  section: AdminSection,
): boolean {
  if (!hasPermission(permissions, section.permission)) {
    return false;
  }
  return (section.additionalPermissions ?? []).every((permission) =>
    hasPermission(permissions, permission),
  );
}

export function listAccessibleAdminSections(
  permissions: readonly string[],
): AdminSection[] {
  return ALL_ADMIN_SECTIONS.filter((section) =>
    canAccessAdminSection(permissions, section),
  );
}

export function listAccessibleAdminGroups(
  permissions: readonly string[],
): AdminSectionGroup[] {
  return ADMIN_SECTION_GROUPS.map((group) => ({
    ...group,
    sections: group.sections.filter((section) =>
      canAccessAdminSection(permissions, section),
    ),
  })).filter((group) => group.sections.length > 0);
}

// Permissions that grant any visibility of the admin area are derived from the
// sections themselves; `canAccessAdminArea` is the single gate used by the
// header gear, the sidebar, and the /admin route guard.
export function canAccessAdminArea(permissions: readonly string[]): boolean {
  return listAccessibleAdminSections(permissions).length > 0;
}
