import {
  isBlockedHostname,
  resolvePublicHttpsTarget,
} from "@/lib/public-fetch";
import type { SsoSettings } from "@/lib/settings/schema";
import {
  NO_AUTO_PROVISION_ROLE_VALUE,
  PRESERVE_AUTO_PROVISION_ROLE_VALUE,
} from "@/lib/sso-constants";

export { NO_AUTO_PROVISION_ROLE_VALUE, PRESERVE_AUTO_PROVISION_ROLE_VALUE };

const ENTRA_ISSUER_PATTERN =
  /^https:\/\/login\.microsoftonline\.com\/([A-Za-z0-9.-]+)\/v2\.0\/?$/i;
const ENTRA_SHARED_TENANTS = new Set(["common", "organizations", "consumers"]);

export function normalizeEntraIdIssuer(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim() ?? "";
  const match = ENTRA_ISSUER_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }
  const tenant = match[1].toLowerCase();
  if (ENTRA_SHARED_TENANTS.has(tenant)) {
    return null;
  }
  return `https://login.microsoftonline.com/${match[1]}/v2.0`;
}

export function getEntraIdTenantIssuerFromEnv(): string | null {
  return normalizeEntraIdIssuer(process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER);
}

export type SsoProviderOptions = {
  entraIdTenantPinned?: boolean;
};

export type SsoProviderConfig = Pick<
  SsoSettings,
  | "entraIdEnabled"
  | "entraIdClientId"
  | "googleEnabled"
  | "googleClientId"
  | "oidcEnabled"
  | "oidcClientId"
  | "oidcIssuer"
  | "allowedDomain"
>;

export type SsoProviderSecretStatus = {
  entraId: boolean;
  google: boolean;
  oidc: boolean;
};

export function isEntraIdConfigured(
  settings: SsoProviderConfig,
  secrets: SsoProviderSecretStatus,
  options: SsoProviderOptions = {},
): boolean {
  return (
    settings.entraIdEnabled &&
    settings.entraIdClientId.trim().length > 0 &&
    secrets.entraId &&
    options.entraIdTenantPinned === true &&
    isValidSsoAllowedDomain(settings.allowedDomain)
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

export function isValidOidcIssuer(value: string | null | undefined): boolean {
  const trimmed = value?.trim() ?? "";
  if (
    trimmed.length === 0 ||
    trimmed.length > 2048 ||
    /[\s\u0000-\u001f\u007f]/.test(trimmed) ||
    trimmed.includes("?") ||
    trimmed.includes("#")
  ) {
    return false;
  }

  let issuerUrl: URL;
  try {
    issuerUrl = new URL(trimmed);
  } catch {
    return false;
  }

  if (issuerUrl.protocol !== "https:" || !issuerUrl.hostname) {
    return false;
  }
  if (
    issuerUrl.username ||
    issuerUrl.password ||
    issuerUrl.search ||
    issuerUrl.hash
  ) {
    return false;
  }

  return !isBlockedHostname(issuerUrl.hostname);
}

export async function validateOidcIssuerWithDns(
  value: string,
): Promise<boolean> {
  if (!isValidOidcIssuer(value)) {
    return false;
  }
  const target = await resolvePublicHttpsTarget(value.trim());
  return target.ok;
}

export function isOidcConfigured(
  settings: SsoProviderConfig,
  secrets: SsoProviderSecretStatus,
): boolean {
  return (
    settings.oidcEnabled &&
    settings.oidcClientId.trim().length > 0 &&
    isValidOidcIssuer(settings.oidcIssuer) &&
    secrets.oidc
  );
}

export function countConfiguredSsoProviders(
  settings: SsoProviderConfig,
  secrets: SsoProviderSecretStatus,
  options: SsoProviderOptions = {},
): number {
  let count = 0;
  if (isEntraIdConfigured(settings, secrets, options)) count += 1;
  if (isGoogleConfigured(settings, secrets)) count += 1;
  if (isOidcConfigured(settings, secrets)) count += 1;
  return count;
}

export function isLocalAuthDisabled(
  settings: SsoProviderConfig & { disableLocalAuth: boolean },
  secrets: SsoProviderSecretStatus,
  options: SsoProviderOptions = {},
): boolean {
  return (
    settings.disableLocalAuth &&
    countConfiguredSsoProviders(settings, secrets, options) > 0
  );
}

export function normalizeAllowedDomain(allowedDomain: string): string {
  return allowedDomain.trim().replace(/^@/, "").toLowerCase();
}

export function isValidSsoAllowedDomain(allowedDomain: string): boolean {
  const normalized = normalizeAllowedDomain(allowedDomain);
  return (
    normalized.length > 0 &&
    !normalized.includes("@") &&
    !/\s/.test(normalized) &&
    !normalized.startsWith(".") &&
    !normalized.endsWith(".") &&
    !normalized.includes("..")
  );
}

export function isVerifiedSsoEmail(params: {
  provider: string;
  emailVerified: unknown;
  allowedDomain: string;
}): boolean {
  if (params.provider === "microsoft-entra-id") {
    return isValidSsoAllowedDomain(params.allowedDomain);
  }
  return params.emailVerified === true;
}

export function canProvisionUnknownSsoUser(
  settings: Pick<SsoSettings, "allowedDomain">,
): boolean {
  return isValidSsoAllowedDomain(settings.allowedDomain);
}

export function canLinkSsoIdentityByEmail(provider: string): boolean {
  return provider === "google";
}

export function emailMatchesAllowedDomain(
  email: string,
  allowedDomain: string,
): boolean {
  if (allowedDomain.trim().length === 0) return true;
  if (!isValidSsoAllowedDomain(allowedDomain)) return false;
  const normalizedDomain = normalizeAllowedDomain(allowedDomain);
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail.length === 0 || /\s/.test(normalizedEmail)) return false;
  const parts = normalizedEmail.split("@");
  if (parts.length !== 2) return false;
  const [localPart, emailDomain] = parts;
  if (!localPart || !emailDomain) return false;
  return emailDomain === normalizedDomain;
}
