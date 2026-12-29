import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { SsoButtons } from "@/components/auth/sso-buttons";
import { SectionCard } from "@/components/section-card";
import { Link } from "@/components/ui/link";
import { Separator } from "@/components/ui/separator";
import { getCurrentUser } from "@/lib/auth";
import { resolveLandingPath } from "@/lib/landing";
import { shouldShowLocalAuth, verifyBreakGlassToken } from "@/lib/break-glass";
import { getClientIp } from "@/lib/client-ip";
import { countUsers } from "@/lib/db/users";
import { rateLimit } from "@/lib/rate-limit";
import {
  getAssessmentSettings,
  getBreakGlassHash,
  getSsoSecretConfigured,
  getSsoSettings,
} from "@/lib/settings";
import {
  getEntraIdTenantIssuerFromEnv,
  isEntraIdConfigured,
  isGoogleConfigured,
  isOidcConfigured,
} from "@/lib/sso-policy";

import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Auth.login");
  return { title: translations("title") };
}

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  if ((await countUsers()) === 0) {
    redirect("/setup");
  }
  const signedInUser = await getCurrentUser();
  if (signedInUser) {
    redirect(resolveLandingPath(signedInUser.permissions));
  }

  const translations = await getTranslations("Auth.login");
  const [ssoSettings, ssoSecrets] = await Promise.all([
    getSsoSettings(),
    getSsoSecretConfigured(),
  ]);
  const ssoProviders: { id: string; label: string }[] = [];
  if (
    isEntraIdConfigured(ssoSettings, ssoSecrets, {
      entraIdTenantPinned: getEntraIdTenantIssuerFromEnv() !== null,
    })
  ) {
    ssoProviders.push({
      id: "microsoft-entra-id",
      label: "Microsoft Entra ID",
    });
  }
  if (isGoogleConfigured(ssoSettings, ssoSecrets)) {
    ssoProviders.push({ id: "google", label: "Google Workspace" });
  }
  if (isOidcConfigured(ssoSettings, ssoSecrets)) {
    ssoProviders.push({
      id: "oidc",
      label: ssoSettings.oidcName || "Single Sign‑On",
    });
  }
  if (ssoSettings.disableLocalAuth && ssoProviders.length === 0) {
    console.warn(
      "[auth] disableLocalAuth is enabled but no usable SSO provider is configured; local sign-in remains available.",
    );
  }

  const params = await searchParams;
  const breakGlassToken =
    typeof params.breakGlass === "string" ? params.breakGlass : "";
  let breakGlassValid = false;
  if (ssoSettings.disableLocalAuth && breakGlassToken) {
    const { breakGlassPerMin } = await getAssessmentSettings();
    const requestHeaders = await headers();
    const clientIp = getClientIp(requestHeaders);
    if (rateLimit("break-glass", clientIp, breakGlassPerMin)) {
      const hash = await getBreakGlassHash();
      breakGlassValid = hash
        ? await verifyBreakGlassToken(breakGlassToken, hash)
        : false;
    }
  }

  const showLocalAuth = shouldShowLocalAuth({
    disableLocalAuth: ssoSettings.disableLocalAuth,
    ssoProviderCount: ssoProviders.length,
    breakGlassValid,
  });

  return (
    <SectionCard
      title={translations("title")}
      description={translations("description")}
    >
      <div className="flex flex-col gap-4">
        {showLocalAuth ? (
          <>
            <LoginForm
              breakGlassToken={breakGlassValid ? breakGlassToken : ""}
            />
            <Link
              href="/forgot-password"
              variant="muted"
              className="hover:text-primary-text text-center text-xs hover:underline"
            >
              {translations("forgot")}
            </Link>
          </>
        ) : null}
        {showLocalAuth && ssoProviders.length > 0 ? (
          <div className="flex items-center gap-3">
            <Separator className="flex-1" />
            <span className="text-muted-foreground text-xs">
              {translations("or")}
            </span>
            <Separator className="flex-1" />
          </div>
        ) : null}
        {ssoProviders.length > 0 ? (
          <SsoButtons providers={ssoProviders} />
        ) : null}
      </div>
    </SectionCard>
  );
}
