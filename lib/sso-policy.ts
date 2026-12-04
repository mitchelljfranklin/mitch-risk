import type { SsoSettings } from "@/lib/settings/schema";

export type SsoProviderConfig = Pick<
  SsoSettings,
  | "entraIdEnabled"
  | "entraIdClientId"
  | "googleEnabled"
  | "googleClientId"
  | "oidcEnabled"
  | "oidcClientId"
  | "oidcIssuer"
>;

export function countConfiguredSsoProviders(
  settings: SsoProviderConfig,
): number {
  let count = 0;
  if (settings.entraIdEnabled && settings.entraIdClientId) {
    count += 1;
  }
  if (settings.googleEnabled && settings.googleClientId) {
    count += 1;
  }
  if (settings.oidcEnabled && settings.oidcClientId && settings.oidcIssuer) {
    count += 1;
  }
  return count;
}

export function isLocalAuthDisabled(
  settings: SsoProviderConfig & { disableLocalAuth: boolean },
): boolean {
  return settings.disableLocalAuth && countConfiguredSsoProviders(settings) > 0;
}

export function isVerifiedSsoEmail(params: {
  provider: string;
  emailVerified: unknown;
  allowedDomain: string;
}): boolean {
  if (params.provider === "microsoft-entra-id") {
    return params.allowedDomain.trim().length > 0;
  }
  return params.emailVerified === true;
}

export function canProvisionUnknownSsoUser(
  settings: Pick<SsoSettings, "allowedDomain">,
): boolean {
  return settings.allowedDomain.trim().length > 0;
}

export function canLinkSsoIdentityByEmail(provider: string): boolean {
  return provider !== "microsoft-entra-id";
}

export function emailMatchesAllowedDomain(
  email: string,
  allowedDomain: string,
): boolean {
  const normalizedDomain = allowedDomain.trim().replace(/^@/, "").toLowerCase();
  if (!normalizedDomain) return true;
  const emailDomain = email.split("@")[1]?.toLowerCase() ?? "";
  return emailDomain === normalizedDomain;
}
