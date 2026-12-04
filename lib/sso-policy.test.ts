import { describe, expect, it } from "vitest";

import {
  canLinkSsoIdentityByEmail,
  canProvisionUnknownSsoUser,
  countConfiguredSsoProviders,
  emailMatchesAllowedDomain,
  isLocalAuthDisabled,
  isVerifiedSsoEmail,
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

describe("countConfiguredSsoProviders", () => {
  it("counts only providers with the fields required to complete a login", () => {
    expect(countConfiguredSsoProviders(completeConfig)).toBe(0);
    expect(
      countConfiguredSsoProviders({
        ...completeConfig,
        entraIdEnabled: true,
      }),
    ).toBe(0);
    expect(
      countConfiguredSsoProviders({
        ...completeConfig,
        entraIdEnabled: true,
        entraIdClientId: "entra-client",
        googleEnabled: true,
        googleClientId: "google-client",
      }),
    ).toBe(2);
    expect(
      countConfiguredSsoProviders({
        ...completeConfig,
        oidcEnabled: true,
        oidcClientId: "oidc-client",
      }),
    ).toBe(0);
    expect(
      countConfiguredSsoProviders({
        ...completeConfig,
        oidcEnabled: true,
        oidcClientId: "oidc-client",
        oidcIssuer: "https://idp.example.test",
      }),
    ).toBe(1);
  });
});

describe("isLocalAuthDisabled", () => {
  it("is only enforced when disabled and at least one provider works", () => {
    expect(
      isLocalAuthDisabled({ ...completeConfig, disableLocalAuth: true }),
    ).toBe(false);
    expect(
      isLocalAuthDisabled({
        ...completeConfig,
        disableLocalAuth: true,
        entraIdEnabled: true,
        entraIdClientId: "entra-client",
      }),
    ).toBe(true);
    expect(
      isLocalAuthDisabled({
        ...completeConfig,
        disableLocalAuth: false,
        entraIdEnabled: true,
        entraIdClientId: "entra-client",
      }),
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
  });
});

describe("SSO provisioning policy", () => {
  it("requires a configured domain before creating unknown users", () => {
    expect(canProvisionUnknownSsoUser({ allowedDomain: "" })).toBe(false);
    expect(canProvisionUnknownSsoUser({ allowedDomain: "   " })).toBe(false);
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
