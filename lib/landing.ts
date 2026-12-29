import { firstAccessibleAdminHref } from "@/lib/admin-nav";
import { PERMISSIONS, type Permission, hasPermission } from "@/lib/permissions";

type LandingPage = {
  href: string;
  permission: Permission;
};

const WORKSPACE_LANDING_PAGES: readonly LandingPage[] = [
  { href: "/dashboard", permission: PERMISSIONS.VENDORS_VIEW },
  { href: "/assessments", permission: PERMISSIONS.ASSESSMENTS_VIEW },
  { href: "/frameworks", permission: PERMISSIONS.FRAMEWORKS_VIEW },
  { href: "/templates", permission: PERMISSIONS.TEMPLATES_VIEW },
  { href: "/self-assessment", permission: PERMISSIONS.ASSESSMENTS_CREATE },
];

export function hasWorkspaceLandingPage(
  permissions: readonly string[],
): boolean {
  return WORKSPACE_LANDING_PAGES.some((page) =>
    hasPermission(permissions, page.permission),
  );
}

export function resolveLandingPath(permissions: readonly string[]): string {
  const workspacePage = WORKSPACE_LANDING_PAGES.find((page) =>
    hasPermission(permissions, page.permission),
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
