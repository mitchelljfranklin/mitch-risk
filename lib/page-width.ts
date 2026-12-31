export type PageWidth = "constrained" | "wide" | "full";

export function isPageWidth(value: unknown): value is PageWidth {
  return value === "constrained" || value === "wide" || value === "full";
}

export const FULL_WIDTH_ROUTES = ["/dashboard", "/reports/portfolio"];

export const WIDE_ROUTES = [
  "/admin/api",
  "/admin/audit",
  "/admin/email-tracking",
  "/admin/roles",
  "/admin/users",
  "/admin/webhooks",
  "/assessments",
  "/frameworks",
  "/risk-register",
  "/self-assessment",
  "/templates",
  "/trust-center",
  "/vendors",
];

export function isRouteMatch(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

export function resolvePageWidth(
  setting: PageWidth,
  pathname: string,
): PageWidth {
  if (
    setting === "full" ||
    FULL_WIDTH_ROUTES.some((route) => isRouteMatch(pathname, route))
  ) {
    return "full";
  }
  if (
    setting === "constrained" &&
    WIDE_ROUTES.some((route) => isRouteMatch(pathname, route))
  ) {
    return "wide";
  }
  return setting;
}
