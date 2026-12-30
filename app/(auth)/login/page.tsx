import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { SsoButtons } from "@/components/auth/sso-buttons";
import { SectionCard } from "@/components/section-card";
import { getCurrentUser } from "@/lib/auth";
import { resolveLandingPath } from "@/lib/landing";
import { countUsers } from "@/lib/db/users";
import { getSsoSecretConfigured, getSsoSettings } from "@/lib/settings";
import {
  getEntraIdTenantIssuerFromEnv,
  isEntraIdConfigured,
  isGoogleConfigured,
  isOidcConfigured,
} from "@/lib/sso-policy";

import { LocalAuthSection } from "./local-auth-section";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Auth.login");
  return { title: translations("title") };
}

export default async function LoginPage() {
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
      "[auth] disableLocalAuth is enabled but no usable SSO provider is configured; local sign-in is locked until SSO is fixed or a break-glass URL is used.",
    );
  }

  return (
    <SectionCard
      title={translations("title")}
      description={translations("description")}
    >
      <div className="flex flex-col gap-4">
        <LocalAuthSection
          disableLocalAuth={ssoSettings.disableLocalAuth}
          hasSsoProviders={ssoProviders.length > 0}
        />
        {ssoProviders.length > 0 ? (
          <SsoButtons providers={ssoProviders} />
        ) : null}
      </div>
    </SectionCard>
  );
}
