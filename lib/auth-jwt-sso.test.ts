import { describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({
  configFactory: null as
    | (() => Promise<{
        callbacks: {
          jwt: (params: Record<string, unknown>) => Promise<unknown>;
        };
      }>)
    | null,
}));

vi.mock("next-auth", () => ({
  default: (factory: typeof captured.configFactory) => {
    captured.configFactory = factory;
    return {
      handlers: {},
      auth: vi.fn(),
      signIn: vi.fn(),
      signOut: vi.fn(),
    };
  },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("@/lib/settings", () => ({
  consumeBreakGlassToken: vi.fn(async () => false),
  getAssessmentSettings: vi.fn(async () => ({
    loginRateLimitPerMin: 10,
    sessionTimeoutMinutes: 30,
  })),
  getSsoSecretConfigured: vi.fn(async () => ({
    entraId: false,
    google: false,
    oidc: false,
  })),
  getSsoSecrets: vi.fn(async () => ({
    entraId: null,
    google: null,
    oidc: null,
  })),
  getSsoSettings: vi.fn(async () => ({
    allowedDomain: "",
    autoProvisionRoleId: "",
    disableLocalAuth: false,
    entraIdEnabled: false,
    entraIdClientId: "",
    googleEnabled: false,
    googleClientId: "",
    oidcEnabled: false,
    oidcClientId: "",
    oidcIssuer: "",
    oidcName: "",
  })),
}));

import "@/lib/auth";

describe("SSO jwt callback", () => {
  it("returns null so no session cookie is issued when SSO resolution fails", async () => {
    if (!captured.configFactory) {
      throw new Error("NextAuth config factory was not captured.");
    }
    const config = await captured.configFactory();
    const token = await config.callbacks.jwt({
      token: {},
      account: {
        provider: "google",
        providerAccountId: `missing-${Date.now()}`,
        type: "oauth",
      },
      user: { email: "unknown-sso@example.test", name: "Unknown" },
    });

    expect(token).toBeNull();
  });
});
