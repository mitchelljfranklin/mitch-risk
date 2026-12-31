import { AppSidebar } from "@/components/app-sidebar";
import { AdminNavButton } from "@/components/admin-nav-button";
import { GlobalCreateMenu } from "@/components/global-create-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { Separator } from "@/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { UserMenu } from "@/components/user-menu";
import { PageMain } from "@/components/page-main";
import { ScrollToTop } from "@/components/scroll-to-top";
import { ScrollLockFix } from "@/components/scroll-lock-fix";
import { Toaster } from "@/components/ui/sonner";
import { KeyboardShortcuts } from "@/components/keyboard-shortcuts";
import { IdleTimer } from "@/components/idle-timer";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { canAccessAdminArea } from "@/lib/admin-nav";
import {
  SIDEBAR_COOKIE_NAME,
  parseSidebarOpenCookie,
} from "@/lib/sidebar-state";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getUpdateState } from "@/lib/updates";
import {
  getAppearanceSettings,
  getAssessmentSettings,
  getOrganizationSettings,
} from "@/lib/settings";

export default async function InternalLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();
  const translations = await getTranslations("Shell");
  const cookieStore = await cookies();
  const defaultSidebarOpen = parseSidebarOpenCookie(
    cookieStore.get(SIDEBAR_COOKIE_NAME)?.value,
  );
  const [organization, appearance, assessment] = await Promise.all([
    getOrganizationSettings(),
    getAppearanceSettings(),
    getAssessmentSettings(),
  ]);
  const canAccessAdmin = canAccessAdminArea(user.permissions);
  const canViewProfile = hasPermission(
    user.permissions,
    PERMISSIONS.PROFILE_VIEW,
  );
  const updateState = canAccessAdmin ? await getUpdateState() : null;

  return (
    <>
      <ScrollLockFix />
      <IdleTimer timeoutMinutes={assessment.sessionTimeoutMinutes} />
      <KeyboardShortcuts permissions={user.permissions} />
      <SidebarProvider defaultOpen={defaultSidebarOpen}>
        <AppSidebar
          orgName={organization.name}
          permissions={user.permissions}
          hasLogo={Boolean(appearance.logoKey)}
          logoKey={appearance.logoKey ?? ""}
        />
        <SidebarInset>
          <header className="bg-background sticky top-0 z-10 flex h-[var(--app-header-height)] items-center gap-2 border-b px-4">
            <SidebarTrigger label={translations("sidebar.toggle")} />
            <Separator orientation="vertical" className="me-2 h-4" />
            <div className="flex-1" />
            <GlobalCreateMenu permissions={user.permissions} />
            {canAccessAdmin ? (
              <AdminNavButton
                updateAvailable={updateState?.updateAvailable ?? false}
              />
            ) : null}
            <ThemeToggle />
            <UserMenu
              name={user.name ?? user.email ?? "Account"}
              email={user.email ?? ""}
              role={user.roleName}
              canViewProfile={canViewProfile}
            />
          </header>
          <PageMain pageWidth={appearance.pageWidth}>{children}</PageMain>
          <ScrollToTop />
        </SidebarInset>
      </SidebarProvider>
      <Toaster />
    </>
  );
}
