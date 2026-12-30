"use client";

import {
  ArrowLeft,
  Braces,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  ClipboardPenLine,
  Gauge,
  HardDrive,
  HeartPulse,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Library,
  Mail,
  Palette,
  PieChart,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShieldEllipsis,
  Target,
  Users,
  Webhook,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ComponentType } from "react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  ADMIN_SECTION_GROUPS,
  type AdminSection,
  canAccessAdminArea,
  canAccessAdminSection,
} from "@/lib/admin-nav";
import { hasWorkspaceLandingPage } from "@/lib/landing";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { cn } from "@/lib/utils";

type AppSidebarProps = {
  orgName: string;
  permissions: string[];
  hasLogo: boolean;
  logoKey: string;
};

const SECTION_ICONS: Record<string, ComponentType> = {
  "/admin/general": Building2,
  "/admin/appearance": Palette,
  "/admin/email": Mail,
  "/admin/email-tracking": Inbox,
  "/admin/scoring": Target,
  "/admin/scheduling": CalendarClock,
  "/admin/storage": HardDrive,
  "/admin/users": Users,
  "/admin/roles": ShieldCheck,
  "/admin/sign-in": KeyRound,
  "/admin/rate-limits": Gauge,
  "/admin/api": Braces,
  "/admin/webhooks": Webhook,
  "/admin/audit": ScrollText,
  "/admin/health": HeartPulse,
};

export function AppSidebar({
  orgName,
  permissions,
  hasLogo,
  logoKey,
}: AppSidebarProps) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();

  const inAdminArea = pathname === "/admin" || pathname.startsWith("/admin/");

  return (
    <Sidebar>
      <SidebarHeader className="from-primary/10 via-primary/5 bg-gradient-to-b to-transparent pb-2">
        <div className="flex items-center gap-2 px-2 py-1.5">
          {hasLogo ? (
            <img
              src={`/api/brand/logo?v=${logoKey}`}
              alt={orgName}
              width={120}
              height={32}
              loading="lazy"
              className="h-8 w-auto max-w-[120px] rounded object-contain"
            />
          ) : (
            <ShieldCheck className="size-5" />
          )}
          <span dir="auto" className="truncate font-semibold" title={orgName}>
            {orgName}
          </span>
        </div>
      </SidebarHeader>
      <SidebarContent
        onClick={(event) => {
          if (!isMobile) return;
          const target = event.target;
          if (target instanceof Element && target.closest("a")) {
            setOpenMobile(false);
          }
        }}
      >
        {inAdminArea ? (
          <AdminNav permissions={permissions} />
        ) : (
          <WorkspaceNav permissions={permissions} pathname={pathname} />
        )}
      </SidebarContent>
    </Sidebar>
  );
}

type NavProps = {
  permissions: string[];
  pathname: string;
};

type NavIconProps = {
  icon: ComponentType<{ className?: string }>;
  active: boolean;
};

function NavIcon({ icon: Icon, active }: NavIconProps) {
  return (
    <span
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-lg transition-colors",
        active
          ? "bg-primary text-primary-foreground"
          : "bg-muted text-muted-foreground",
      )}
    >
      <Icon className="size-3.5" />
    </span>
  );
}

function WorkspaceNav({ permissions, pathname }: NavProps) {
  const translations = useTranslations("Shell.workspace");
  const riskItems = [
    {
      key: "vendors",
      href: "/vendors",
      icon: Building2,
      permissions: [PERMISSIONS.VENDORS_VIEW],
    },
    {
      key: "assessments",
      href: "/assessments",
      icon: ClipboardCheck,
      permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
    },
    {
      key: "riskRegister",
      href: "/risk-register",
      icon: ShieldAlert,
      permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
    },
    {
      key: "selfAssessment",
      href: "/self-assessment",
      icon: ClipboardPenLine,
      permissions: [
        PERMISSIONS.ASSESSMENTS_CREATE,
        PERMISSIONS.ASSESSMENTS_EDIT,
      ],
    },
  ].filter((item) =>
    item.permissions.every((permission) =>
      hasPermission(permissions, permission),
    ),
  );

  const frameworkItems = [
    {
      key: "frameworks",
      href: "/frameworks",
      icon: Library,
      permissions: [PERMISSIONS.FRAMEWORKS_VIEW],
    },
    {
      key: "templates",
      href: "/templates",
      icon: ClipboardList,
      permissions: [PERMISSIONS.TEMPLATES_VIEW],
    },
  ].filter((item) =>
    item.permissions.every((permission) =>
      hasPermission(permissions, permission),
    ),
  );

  const canManage = canAccessAdminArea(permissions);
  const canManageTrustCenter = hasPermission(
    permissions,
    PERMISSIONS.TRUSTCENTER_MANAGE,
  );
  const isDashboardActive =
    pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const isPortfolioActive =
    pathname === "/reports/portfolio" ||
    pathname.startsWith("/reports/portfolio/");
  const isTrustCenterActive =
    pathname === "/trust-center" || pathname.startsWith("/trust-center/");
  const isAdminActive = pathname === "/admin" || pathname.startsWith("/admin/");

  return (
    <>
      {hasPermission(permissions, PERMISSIONS.VENDORS_VIEW) ? (
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={isDashboardActive}>
                  <Link href="/dashboard">
                    <NavIcon
                      icon={LayoutDashboard}
                      active={isDashboardActive}
                    />
                    <span>{translations("dashboard")}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={isPortfolioActive}>
                  <Link href="/reports/portfolio">
                    <NavIcon icon={PieChart} active={isPortfolioActive} />
                    <span>{translations("portfolioOverview")}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ) : null}

      {riskItems.length > 0 ? (
        <SidebarGroup>
          <SidebarGroupLabel>{translations("groups.risk")}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {riskItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={isActive}>
                      <Link href={item.href}>
                        <NavIcon icon={item.icon} active={isActive} />
                        <span>{translations(item.key)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ) : null}

      {frameworkItems.length > 0 ? (
        <SidebarGroup>
          <SidebarGroupLabel>
            {translations("groups.frameworks")}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {frameworkItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={isActive}>
                      <Link href={item.href}>
                        <NavIcon icon={item.icon} active={isActive} />
                        <span>{translations(item.key)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ) : null}

      {canManage || canManageTrustCenter ? (
        <SidebarGroup>
          <SidebarGroupLabel>{translations("groups.manage")}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {canManageTrustCenter ? (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={isTrustCenterActive}>
                    <Link href="/trust-center">
                      <NavIcon
                        icon={ShieldEllipsis}
                        active={isTrustCenterActive}
                      />
                      <span>{translations("trustCenter")}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : null}
              {canManage ? (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={isAdminActive}>
                    <Link href="/admin">
                      <NavIcon icon={Settings} active={isAdminActive} />
                      <span>{translations("admin")}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : null}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ) : null}
    </>
  );
}

function AdminNav({ permissions }: { permissions: string[] }) {
  const translations = useTranslations("Shell.admin");
  const pathname = usePathname();
  const canReturnToWorkspace = hasWorkspaceLandingPage(permissions);

  const groups = ADMIN_SECTION_GROUPS.map((group) => ({
    ...group,
    sections: group.sections.filter((section) =>
      canAccessAdminSection(permissions, section),
    ),
  })).filter((group) => group.sections.length > 0);

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <>
      {canReturnToWorkspace ? (
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip={translations("backToWorkspace")}
                >
                  <Link href="/">
                    <ArrowLeft
                      aria-hidden="true"
                      className="size-4 rtl:rotate-180"
                    />
                    <span>{translations("backToWorkspace")}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ) : null}

      {groups.map((group) => (
        <SidebarGroup key={group.key}>
          <SidebarGroupLabel>
            {translations(`groups.${group.key}`)}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {group.sections.map((section: AdminSection) => {
                const Icon = SECTION_ICONS[section.href] ?? Settings;
                return (
                  <SidebarMenuItem key={section.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive(section.href)}
                    >
                      <Link href={section.href}>
                        <NavIcon icon={Icon} active={isActive(section.href)} />
                        <span>{translations(`sections.${section.key}`)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </>
  );
}
