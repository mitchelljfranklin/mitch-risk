import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({
  configFactory: null as
    | (() => Promise<{
        callbacks: {
          jwt: (params: Record<string, unknown>) => Promise<unknown>;
        };
      }>)
    | null,
}));

const defaultSsoSettings = {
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
};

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
  getSsoSettings: vi.fn(async () => defaultSsoSettings),
}));

import "@/lib/auth";
import { getSsoSettings } from "@/lib/settings";
import { prisma } from "@/lib/prisma";

const createdUserEmails: string[] = [];
const createdRoleIds: string[] = [];

beforeEach(() => {
  vi.mocked(getSsoSettings).mockResolvedValue(defaultSsoSettings);
});

afterAll(async () => {
  if (createdUserEmails.length > 0) {
    await prisma.user.deleteMany({
      where: { email: { in: createdUserEmails } },
    });
  }
  if (createdRoleIds.length > 0) {
    await prisma.role.deleteMany({ where: { id: { in: createdRoleIds } } });
  }
  await prisma.$disconnect();
});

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

  it("handles concurrent first sign-ins for the same SSO identity", async () => {
    if (!captured.configFactory) {
      throw new Error("NextAuth config factory was not captured.");
    }
    const suffix = Date.now();
    const role = await prisma.role.create({
      data: {
        name: `SSO Concurrent Test Role ${suffix}`,
        permissions: [],
      },
      select: { id: true },
    });
    createdRoleIds.push(role.id);
    const email = `sso-concurrent-${suffix}@example.test`;
    createdUserEmails.push(email);
    vi.mocked(getSsoSettings).mockResolvedValue({
      ...defaultSsoSettings,
      allowedDomain: "example.test",
      autoProvisionRoleId: role.id,
    });

    const config = await captured.configFactory();
    const params = {
      token: {},
      account: {
        provider: "google",
        providerAccountId: `concurrent-${suffix}`,
        type: "oauth",
      },
      user: { email, name: "Concurrent SSO" },
    };
    const results = await Promise.all([
      config.callbacks.jwt(params),
      config.callbacks.jwt(params),
    ]);

    for (const result of results) {
      expect(result).not.toBeNull();
      expect((result as { id?: string }).id).toBeTruthy();
    }
    expect((results[0] as { id?: string }).id).toBe(
      (results[1] as { id?: string }).id,
    );
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    expect(
      await prisma.ssoIdentity.count({
        where: { provider: "google", providerId: `concurrent-${suffix}` },
      }),
    ).toBe(1);
  });
});
