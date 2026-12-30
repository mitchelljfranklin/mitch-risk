import { firstAccessibleAdminHref } from "@/lib/admin-nav";
import { PERMISSIONS, type Permission, hasPermission } from "@/lib/permissions";

type LandingPage = {
  href: string;
  permissions: readonly Permission[];
};

const WORKSPACE_LANDING_PAGES: readonly LandingPage[] = [
  { href: "/dashboard", permissions: [PERMISSIONS.VENDORS_VIEW] },
  { href: "/assessments", permissions: [PERMISSIONS.ASSESSMENTS_VIEW] },
  { href: "/frameworks", permissions: [PERMISSIONS.FRAMEWORKS_VIEW] },
  { href: "/templates", permissions: [PERMISSIONS.TEMPLATES_VIEW] },
  {
    href: "/self-assessment",
    permissions: [PERMISSIONS.ASSESSMENTS_CREATE, PERMISSIONS.ASSESSMENTS_EDIT],
  },
];

function canAccessLandingPage(
  page: LandingPage,
  permissions: readonly string[],
): boolean {
  return page.permissions.every((permission) =>
    hasPermission(permissions, permission),
  );
}

export function hasWorkspaceLandingPage(
  permissions: readonly string[],
): boolean {
  return WORKSPACE_LANDING_PAGES.some((page) =>
    canAccessLandingPage(page, permissions),
  );
}

export function resolveLandingPath(permissions: readonly string[]): string {
  const workspacePage = WORKSPACE_LANDING_PAGES.find((page) =>
    canAccessLandingPage(page, permissions),
  );
  if (workspacePage) {
    return workspacePage.href;
  }

  const adminPage = firstAccessibleAdminHref(permissions);
  if (adminPage) {
    return adminPage;
  }

  if (hasPermission(permissions, PERMISSIONS.TRUSTCENTER_MANAGE)) {
    return "/trust-center";
  }

  if (hasPermission(permissions, PERMISSIONS.PROFILE_VIEW)) {
    return "/profile";
  }

  return "/no-access";
}
