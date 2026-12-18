import { getTranslations } from "next-intl/server";

import { LocaleSwitcher } from "@/components/locale-switcher";
import { getAppearanceSettings, getOrganizationSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [appearance, organization] = await Promise.all([
    getAppearanceSettings(),
    getOrganizationSettings(),
  ]);
  const translations = await getTranslations("Auth");

  return (
    <div className="relative grid min-h-svh place-items-center p-4">
      <div className="absolute end-4 top-4 z-10">
        <LocaleSwitcher />
      </div>
      <div className="absolute inset-0 overflow-hidden">
        <div className="from-primary/5 via-background to-primary/10 absolute inset-0 bg-gradient-to-br" />
        <div className="bg-primary/5 absolute end-0 top-0 h-96 w-96 translate-x-1/3 -translate-y-1/3 rounded-full blur-3xl rtl:-translate-x-1/3" />
        <div className="bg-primary/5 absolute start-0 bottom-0 h-64 w-64 -translate-x-1/3 translate-y-1/3 rounded-full blur-3xl rtl:translate-x-1/3" />
      </div>
      <div className="relative w-full max-w-sm" id="main-content">
        {appearance.logoKey ? (
          <div className="mb-8 flex flex-col items-center gap-3">
            <img
              src={`/api/brand/logo?v=${appearance.logoKey}`}
              alt={organization.name}
              width={96}
              height={56}
              loading="lazy"
              className="max-h-14 w-auto max-w-56 object-contain"
            />
            <h1
              dir="auto"
              className="text-muted-foreground text-sm font-medium"
            >
              {organization.name}
            </h1>
          </div>
        ) : (
          <div className="mb-8 text-center">
            <h1 dir="auto" className="text-2xl font-semibold tracking-tight">
              {organization.name}
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {translations("tagline")}
            </p>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
