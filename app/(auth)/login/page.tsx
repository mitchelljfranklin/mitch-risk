import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { SsoButtons } from "@/components/auth/sso-buttons";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  getOrganizationSettings,
  getSsoSettings,
} from "@/lib/settings";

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
  const [ssoSettings, organization] = await Promise.all([
    getSsoSettings(),
    getOrganizationSettings(),
  ]);
  const ssoProviders: { id: string; label: string }[] = [];
  if (ssoSettings.entraIdEnabled && ssoSettings.entraIdClientId) {
    ssoProviders.push({
      id: "microsoft-entra-id",
      label: "Microsoft Entra ID",
    });
  }
  if (ssoSettings.googleEnabled && ssoSettings.googleClientId) {
    ssoProviders.push({ id: "google", label: "Google Workspace" });
  }
  if (
    ssoSettings.oidcEnabled &&
    ssoSettings.oidcClientId &&
    ssoSettings.oidcIssuer
  ) {
    ssoProviders.push({
      id: "oidc",
      label: ssoSettings.oidcName || "Single Sign‑On",
    });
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
    <Card>
      <CardHeader>
        <CardTitle>{organization.name}</CardTitle>
        <CardDescription>{translations("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {showLocalAuth ? (
          <>
            <LoginForm
              breakGlassToken={breakGlassValid ? breakGlassToken : ""}
            />
            <Link
              href="/forgot-password"
              className="hover:text-primary text-muted-foreground text-center text-xs hover:underline"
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
      </CardContent>
    </Card>
  );
}
