import { describe, expect, it } from "vitest";

import {
  canLinkSsoIdentityByEmail,
  canProvisionUnknownSsoUser,
  countConfiguredSsoProviders,
  emailMatchesAllowedDomain,
  isEntraIdConfigured,
  isGoogleConfigured,
  isLocalAuthDisabled,
  isOidcConfigured,
  isValidOidcIssuer,
  isVerifiedSsoEmail,
  isValidSsoAllowedDomain,
  normalizeAllowedDomain,
  normalizeEntraIdIssuer,
} from "@/lib/sso-policy";

const entraPinned = { entraIdTenantPinned: true };

const completeConfig = {
  entraIdEnabled: false,
  entraIdClientId: "",
  googleEnabled: false,
  googleClientId: "",
  oidcEnabled: false,
  oidcClientId: "",
  oidcIssuer: "",
  allowedDomain: "example.test",
  disableLocalAuth: false,
};

const allSecrets = {
  entraId: true,
  google: true,
  oidc: true,
};

const noSecrets = {
  entraId: false,
  google: false,
  oidc: false,
};

describe("countConfiguredSsoProviders", () => {
  it("counts only providers with the fields required to complete a login", () => {
    expect(countConfiguredSsoProviders(completeConfig, allSecrets)).toBe(0);
    expect(
      countConfiguredSsoProviders(
        {
          ...completeConfig,
          entraIdEnabled: true,
        },
        allSecrets,
      ),
    ).toBe(0);
    expect(
      countConfiguredSsoProviders(
        {
          ...completeConfig,
          entraIdEnabled: true,
          entraIdClientId: "entra-client",
          googleEnabled: true,
          googleClientId: "google-client",
        },
        allSecrets,
        entraPinned,
      ),
    ).toBe(2);
    expect(
      countConfiguredSsoProviders(
        {
          ...completeConfig,
          entraIdEnabled: true,
          entraIdClientId: "entra-client",
        },
        allSecrets,
      ),
    ).toBe(0);
    expect(
      countConfiguredSsoProviders(
        {
          ...completeConfig,
          entraIdEnabled: true,
          entraIdClientId: "entra-client",
          allowedDomain: "",
        },
        allSecrets,
        entraPinned,
      ),
    ).toBe(0);
    expect(
      countConfiguredSsoProviders(
        {
          ...completeConfig,
          oidcEnabled: true,
          oidcClientId: "oidc-client",
        },
        allSecrets,
      ),
    ).toBe(0);
    expect(
      countConfiguredSsoProviders(
        {
          ...completeConfig,
          oidcEnabled: true,
          oidcClientId: "oidc-client",
          oidcIssuer: "https://idp.example.test",
        },
        allSecrets,
      ),
    ).toBe(1);
  });

  it("does not count providers without a usable client secret", () => {
    const configured = {
      ...completeConfig,
      entraIdEnabled: true,
      entraIdClientId: "entra-client",
      googleEnabled: true,
      googleClientId: "google-client",
      oidcEnabled: true,
      oidcClientId: "oidc-client",
      oidcIssuer: "https://idp.example.test",
    };
    expect(
      countConfiguredSsoProviders(configured, noSecrets, entraPinned),
    ).toBe(0);
    expect(
      countConfiguredSsoProviders(configured, allSecrets, entraPinned),
    ).toBe(3);
    expect(
      countConfiguredSsoProviders(
        configured,
        {
          entraId: true,
          google: false,
          oidc: false,
        },
        entraPinned,
      ),
    ).toBe(1);
  });

  it("rejects whitespace-only identifiers and issuers", () => {
    expect(
      isEntraIdConfigured(
        {
          ...completeConfig,
          entraIdEnabled: true,
          entraIdClientId: "   ",
        },
        allSecrets,
        entraPinned,
      ),
    ).toBe(false);
    expect(
      isEntraIdConfigured(
        {
          ...completeConfig,
          entraIdEnabled: true,
          entraIdClientId: "entra-client",
          allowedDomain: "",
        },
        allSecrets,
        entraPinned,
      ),
    ).toBe(false);
    expect(
      isEntraIdConfigured(
        {
          ...completeConfig,
          entraIdEnabled: true,
          entraIdClientId: "entra-client",
          allowedDomain: "@",
        },
        allSecrets,
        entraPinned,
      ),
    ).toBe(false);
    expect(
      isGoogleConfigured(
        {
          ...completeConfig,
          googleEnabled: true,
          googleClientId: "   ",
        },
        allSecrets,
      ),
    ).toBe(false);
    expect(
      isOidcConfigured(
        {
          ...completeConfig,
          oidcEnabled: true,
          oidcClientId: "oidc-client",
          oidcIssuer: "   ",
        },
        allSecrets,
      ),
    ).toBe(false);
  });
});

describe("isLocalAuthDisabled", () => {
  it("honours disableLocalAuth even when a provider configuration is incomplete", () => {
    expect(
      isLocalAuthDisabled(
        { ...completeConfig, disableLocalAuth: true },
        allSecrets,
      ),
    ).toBe(true);
    expect(
      isLocalAuthDisabled(
        {
          ...completeConfig,
          disableLocalAuth: true,
          entraIdEnabled: true,
          entraIdClientId: "entra-client",
        },
        noSecrets,
      ),
    ).toBe(true);
    expect(
      isLocalAuthDisabled(
        {
          ...completeConfig,
          disableLocalAuth: false,
          entraIdEnabled: true,
          entraIdClientId: "entra-client",
        },
        allSecrets,
        entraPinned,
      ),
    ).toBe(false);
  });
});

describe("Custom OIDC issuer validation", () => {
  it("accepts absolute public HTTPS issuer URLs", () => {
    expect(isValidOidcIssuer("https://idp.example.test")).toBe(true);
    expect(isValidOidcIssuer(" https://idp.example.test/realms/main/ ")).toBe(
      true,
    );
    expect(isValidOidcIssuer("https://8.8.8.8/oidc")).toBe(true);
  });

  it.each([
    "",
    "   ",
    "not-a-url",
    "http://idp.example.test",
    "ftp://idp.example.test",
    "https://user:pass@idp.example.test",
    "https://idp.example.test/?foo=bar",
    "https://idp.example.test/?",
    "https://idp.example.test/#fragment",
    "https://idp.example.test/#",
    "https://localhost/realms/main",
    "https://localhost./realms/main",
    "https://127.0.0.1/realms/main",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/realms/main",
    "https://keycloak.internal/realms/main",
    "https://idp.example.test/path with space",
    `https://idp.example.test/${"a".repeat(2048)}`,
  ])("rejects invalid issuer %s", (issuer) => {
    expect(isValidOidcIssuer(issuer)).toBe(false);
  });

  it("does not count invalid issuers as configured while still honouring disabled local auth", () => {
    const invalidOidc = {
      ...completeConfig,
      oidcEnabled: true,
      oidcClientId: "oidc-client",
      oidcIssuer: "http://127.0.0.1/realms/main",
      disableLocalAuth: true,
    };
    expect(isOidcConfigured(invalidOidc, allSecrets)).toBe(false);
    expect(countConfiguredSsoProviders(invalidOidc, allSecrets)).toBe(0);
    expect(isLocalAuthDisabled(invalidOidc, allSecrets)).toBe(true);
  });
});

describe("Entra ID tenant pinning", () => {
  it("accepts GUID tenant v2.0 issuers and normalizes trailing slashes and case", () => {
    expect(
      normalizeEntraIdIssuer(
        "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0/",
      ),
    ).toBe(
      "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0",
    );
    const mixedCase =
      "https://login.microsoftonline.com/ABCDEF01-2345-6789-ABCD-EF0123456789/v2.0";
    expect(normalizeEntraIdIssuer(mixedCase)).toBe(
      "https://login.microsoftonline.com/abcdef01-2345-6789-abcd-ef0123456789/v2.0",
    );
    expect(normalizeEntraIdIssuer(mixedCase)).toBe(
      normalizeEntraIdIssuer(mixedCase.toLowerCase()),
    );
  });

  it("produces the lowercase GUID issuer required for Microsoft OIDC discovery", () => {
    const normalized = normalizeEntraIdIssuer(
      "https://login.microsoftonline.com/ABCDEF01-2345-6789-ABCD-EF0123456789/v2.0/",
    );
    expect(normalized).toBe(
      "https://login.microsoftonline.com/abcdef01-2345-6789-abcd-ef0123456789/v2.0",
    );
    expect(normalized).toMatch(
      /^https:\/\/login\.microsoftonline\.com\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/v2\.0$/,
    );
  });

  it("rejects shared tenants, domain-name tenants, wrong hosts, and malformed issuers", () => {
    for (const invalid of [
      "",
      "https://login.microsoftonline.com/common/v2.0",
      "https://login.microsoftonline.com/organizations/v2.0",
      "https://login.microsoftonline.com/consumers/v2.0",
      "https://login.microsoftonline.com/contoso.onmicrosoft.com/v2.0",
      "https://login.microsoftonline.com/tenant-id/v2.0",
      "https://login.microsoftonline.com/11111111-1111-1111-1111-11111111111/v2.0",
      "https://login.microsoftonline.com/11111111111111111111111111111111/v2.0",
      "http://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0",
      "https://evil.example/11111111-1111-1111-1111-111111111111/v2.0",
      "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v1.0",
    ]) {
      expect(normalizeEntraIdIssuer(invalid)).toBeNull();
    }
  });
});

describe("isVerifiedSsoEmail", () => {
  it("requires an explicit verified claim for Google and generic OIDC", () => {
    expect(
      isVerifiedSsoEmail({
        provider: "google",
        emailVerified: true,
        allowedDomain: "",
      }),
    ).toBe(true);
    expect(
      isVerifiedSsoEmail({
        provider: "google",
        emailVerified: false,
        allowedDomain: "",
      }),
    ).toBe(false);
    expect(
      isVerifiedSsoEmail({
        provider: "google",
        emailVerified: undefined,
        allowedDomain: "",
      }),
    ).toBe(false);
    expect(
      isVerifiedSsoEmail({
        provider: "oidc",
        emailVerified: "true",
        allowedDomain: "",
      }),
    ).toBe(false);
  });

  it("requires a configured domain for Entra ID, which has no verified claim", () => {
    expect(
      isVerifiedSsoEmail({
        provider: "microsoft-entra-id",
        emailVerified: undefined,
        allowedDomain: "example.com",
      }),
    ).toBe(true);
    expect(
      isVerifiedSsoEmail({
        provider: "microsoft-entra-id",
        emailVerified: undefined,
        allowedDomain: "",
      }),
    ).toBe(false);
    expect(
      isVerifiedSsoEmail({
        provider: "microsoft-entra-id",
        emailVerified: undefined,
        allowedDomain: "@",
      }),
    ).toBe(false);
  });
});

describe("allowed-domain validation", () => {
  it("normalizes a leading @ and rejects malformed domains", () => {
    expect(normalizeAllowedDomain(" @Example.COM ")).toBe("example.com");
    expect(isValidSsoAllowedDomain("example.com")).toBe(true);
    expect(isValidSsoAllowedDomain("@example.com")).toBe(true);
    expect(isValidSsoAllowedDomain("")).toBe(false);
    expect(isValidSsoAllowedDomain("   ")).toBe(false);
    expect(isValidSsoAllowedDomain("@")).toBe(false);
    expect(isValidSsoAllowedDomain("bad domain.com")).toBe(false);
    expect(isValidSsoAllowedDomain("a@example.com")).toBe(false);
    expect(isValidSsoAllowedDomain(".example.com")).toBe(false);
    expect(isValidSsoAllowedDomain("example..com")).toBe(false);
    expect(isValidSsoAllowedDomain("https://example.com")).toBe(false);
    expect(isValidSsoAllowedDomain("example.com/path")).toBe(false);
    expect(isValidSsoAllowedDomain("example.com:443")).toBe(false);
    expect(isValidSsoAllowedDomain("exa_mple.com")).toBe(false);
    expect(isValidSsoAllowedDomain("-example.com")).toBe(false);
    expect(isValidSsoAllowedDomain("example-.com")).toBe(false);
  });

  it("rejects multi-@ emails and invalid configured domains during SSO checks", () => {
    expect(
      emailMatchesAllowedDomain("x@company.com@evil.com", "company.com"),
    ).toBe(false);
    expect(emailMatchesAllowedDomain("user@company.com", "@")).toBe(false);
    expect(emailMatchesAllowedDomain("user@ company.com", "company.com")).toBe(
      false,
    );
    expect(emailMatchesAllowedDomain("user@company.com", " company.com ")).toBe(
      true,
    );
    expect(
      isVerifiedSsoEmail({
        provider: "microsoft-entra-id",
        emailVerified: undefined,
        allowedDomain: "@",
      }),
    ).toBe(false);
  });
});

describe("SSO provisioning policy", () => {
  it("requires a configured domain before creating unknown users", () => {
    expect(canProvisionUnknownSsoUser({ allowedDomain: "" })).toBe(false);
    expect(canProvisionUnknownSsoUser({ allowedDomain: "   " })).toBe(false);
    expect(canProvisionUnknownSsoUser({ allowedDomain: "@" })).toBe(false);
    expect(canProvisionUnknownSsoUser({ allowedDomain: "bad domain" })).toBe(
      false,
    );
    expect(canProvisionUnknownSsoUser({ allowedDomain: "example.com" })).toBe(
      true,
    );
  });

  it("only links Google identities to existing accounts by email", () => {
    expect(canLinkSsoIdentityByEmail("microsoft-entra-id")).toBe(false);
    expect(canLinkSsoIdentityByEmail("oidc")).toBe(false);
    expect(canLinkSsoIdentityByEmail("google")).toBe(true);
  });

  it("matches domains case-insensitively and tolerates a leading @", () => {
    expect(emailMatchesAllowedDomain("user@Example.com", "example.com")).toBe(
      true,
    );
    expect(emailMatchesAllowedDomain("user@example.com", "@example.com")).toBe(
      true,
    );
    expect(emailMatchesAllowedDomain("user@evil.test", "example.com")).toBe(
      false,
    );
    expect(emailMatchesAllowedDomain("user@example.com", "")).toBe(true);
  });
});
