"use client";

import { usePathname } from "next/navigation";

export type PageWidth = "constrained" | "wide" | "full";

// Routes that always use the full content width regardless of the Appearance
// "page width" setting — data-dense screens that would otherwise force a lot of
// vertical scrolling inside a narrow reading column.
const FULL_WIDTH_ROUTES = ["/dashboard"];

// Data-dense screens never render narrower than Wide, even when the global
// setting is Constrained.
const WIDE_ROUTES = [
  "/admin/audit",
  "/admin/email-tracking",
  "/admin/roles",
  "/admin/users",
  "/assessments",
  "/frameworks",
  "/risk-register",
  "/self-assessment",
  "/templates",
  "/vendors",
];

const WIDTH_CLASSES: Record<PageWidth, string> = {
  constrained: "mx-auto w-full max-w-6xl",
  wide: "mx-auto w-full max-w-[96rem]",
  full: "",
};

function isRouteMatch(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

function resolvePageWidth(setting: PageWidth, pathname: string): PageWidth {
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

export function PageMain({
  pageWidth,
  children,
}: {
  pageWidth: PageWidth;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const resolvedWidth = resolvePageWidth(pageWidth, pathname);

  return (
    <main
      id="main-content"
      className={`flex-1 p-6 ${WIDTH_CLASSES[resolvedWidth]}`}
    >
      {children}
    </main>
  );
}
