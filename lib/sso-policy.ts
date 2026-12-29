import type { SsoSettings } from "@/lib/settings/schema";

export const NO_AUTO_PROVISION_ROLE_VALUE = "__none__";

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

export type SsoProviderSecretStatus = {
  entraId: boolean;
  google: boolean;
  oidc: boolean;
};

export function isEntraIdConfigured(
  settings: SsoProviderConfig,
  secrets: SsoProviderSecretStatus,
): boolean {
  return (
    settings.entraIdEnabled &&
    settings.entraIdClientId.trim().length > 0 &&
    secrets.entraId
  );
}

export function isGoogleConfigured(
  settings: SsoProviderConfig,
  secrets: SsoProviderSecretStatus,
): boolean {
  return (
    settings.googleEnabled &&
    settings.googleClientId.trim().length > 0 &&
    secrets.google
  );
}

export function isOidcConfigured(
  settings: SsoProviderConfig,
  secrets: SsoProviderSecretStatus,
): boolean {
  return (
    settings.oidcEnabled &&
    settings.oidcClientId.trim().length > 0 &&
    settings.oidcIssuer.trim().length > 0 &&
    secrets.oidc
  );
}

export function countConfiguredSsoProviders(
  settings: SsoProviderConfig,
  secrets: SsoProviderSecretStatus,
): number {
  let count = 0;
  if (isEntraIdConfigured(settings, secrets)) count += 1;
  if (isGoogleConfigured(settings, secrets)) count += 1;
  if (isOidcConfigured(settings, secrets)) count += 1;
  return count;
}

export function isLocalAuthDisabled(
  settings: SsoProviderConfig & { disableLocalAuth: boolean },
  secrets: SsoProviderSecretStatus,
): boolean {
  return (
    settings.disableLocalAuth &&
    countConfiguredSsoProviders(settings, secrets) > 0
  );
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
