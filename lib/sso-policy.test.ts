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
  isVerifiedSsoEmail,
  isValidSsoAllowedDomain,
  normalizeAllowedDomain,
} from "@/lib/sso-policy";

const completeConfig = {
  entraIdEnabled: false,
  entraIdClientId: "",
  googleEnabled: false,
  googleClientId: "",
  oidcEnabled: false,
  oidcClientId: "",
  oidcIssuer: "",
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
      ),
    ).toBe(2);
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
    expect(countConfiguredSsoProviders(configured, noSecrets)).toBe(0);
    expect(countConfiguredSsoProviders(configured, allSecrets)).toBe(3);
    expect(
      countConfiguredSsoProviders(configured, {
        entraId: true,
        google: false,
        oidc: false,
      }),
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
  it("is only enforced when disabled and at least one provider works with a secret", () => {
    expect(
      isLocalAuthDisabled(
        { ...completeConfig, disableLocalAuth: true },
        allSecrets,
      ),
    ).toBe(false);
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
    ).toBe(false);
    expect(
      isLocalAuthDisabled(
        {
          ...completeConfig,
          disableLocalAuth: true,
          entraIdEnabled: true,
          entraIdClientId: "entra-client",
        },
        allSecrets,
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
      ),
    ).toBe(false);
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

  it("never links an Entra identity to an existing account by email", () => {
    expect(canLinkSsoIdentityByEmail("microsoft-entra-id")).toBe(false);
    expect(canLinkSsoIdentityByEmail("google")).toBe(true);
    expect(canLinkSsoIdentityByEmail("oidc")).toBe(true);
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
