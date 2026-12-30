import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type CapturedSession = {
  user: Record<string, unknown> & { permissions?: string[] };
};

type CapturedConfig = {
  callbacks: {
    signIn: (params: {
      account?: { provider?: string } | null;
      profile?: Record<string, unknown> | null;
    }) => Promise<boolean>;
    jwt: (params: Record<string, unknown>) => Promise<unknown>;
    session: (params: {
      session: CapturedSession;
      token: Record<string, unknown>;
    }) => Promise<CapturedSession>;
  };
  events: {
    signOut: (params: {
      token: Record<string, unknown> | null;
    }) => Promise<void>;
  };
  providers: {
    id?: string;
    issuer?: string;
    options?: {
      authorize?: (
        credentials: Record<string, unknown>,
        request?: unknown,
      ) => Promise<unknown>;
      issuer?: string;
    };
    [key: symbol]: unknown;
  }[];
};

const captured = vi.hoisted(() => ({
  configFactory: null as (() => Promise<CapturedConfig>) | null,
  auth: vi.fn(async (): Promise<CapturedSession | null> => null),
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  }),
  customFetch: Symbol("custom-fetch"),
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

const defaultSecretStatus = {
  entraId: false,
  google: false,
  oidc: false,
};

vi.mock("next-auth", () => ({
  customFetch: captured.customFetch,
  default: (factory: typeof captured.configFactory) => {
    captured.configFactory = factory;
    return {
      handlers: {},
      auth: captured.auth,
      signIn: vi.fn(),
      signOut: vi.fn(),
    };
  },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/navigation", () => ({
  redirect: captured.redirect,
}));

vi.mock("@/lib/settings", () => ({
  consumeBreakGlassToken: vi.fn(async () => false),
  getAssessmentSettings: vi.fn(async () => ({
    loginRateLimitPerMin: 10,
    sessionTimeoutMinutes: 30,
  })),
  getSsoSecretConfigured: vi.fn(async () => defaultSecretStatus),
  getSsoSecrets: vi.fn(async () => ({
    entraId: null,
    google: null,
    oidc: null,
  })),
  getSsoSettings: vi.fn(async () => defaultSsoSettings),
}));

import "@/lib/auth";
import {
  getCurrentUser,
  requireAnyPermission,
  requirePermission,
  requireUser,
} from "@/lib/auth";
import { createUser, rotateUserSessionVersion } from "@/lib/db/users";
import { prisma } from "@/lib/prisma";
import { resetRateLimitStore } from "@/lib/rate-limit";
import {
  consumeBreakGlassToken,
  getAssessmentSettings,
  getSsoSecretConfigured,
  getSsoSecrets,
  getSsoSettings,
} from "@/lib/settings";

const createdUserEmails: string[] = [];
const createdRoleIds: string[] = [];

async function createTestRole(permissions: string[]): Promise<string> {
  const role = await prisma.role.create({
    data: {
      name: `Auth Callback Test Role ${Date.now()}-${Math.random()}`,
      permissions,
    },
    select: { id: true },
  });
  createdRoleIds.push(role.id);
  return role.id;
}

beforeEach(() => {
  resetRateLimitStore();
  captured.auth.mockReset();
  captured.auth.mockResolvedValue(null);
  captured.redirect.mockClear();
  vi.mocked(getSsoSettings).mockResolvedValue(defaultSsoSettings);
  vi.mocked(getSsoSecretConfigured).mockResolvedValue(defaultSecretStatus);
  vi.mocked(getSsoSecrets).mockResolvedValue({
    entraId: null,
    google: null,
    oidc: null,
  });
  vi.mocked(consumeBreakGlassToken).mockReset();
  vi.mocked(getAssessmentSettings).mockResolvedValue({
    loginRateLimitPerMin: 10,
    sessionTimeoutMinutes: 30,
  } as never);
});

afterAll(async () => {
  if (createdUserEmails.length > 0) {
    const users = await prisma.user.findMany({
      where: { email: { in: createdUserEmails } },
      select: { id: true },
    });
    const userIds = users.map((user) => user.id);
    if (userIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { userId: { in: userIds } },
            { entityType: "User", entityId: { in: userIds } },
          ],
        },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  }
  if (createdRoleIds.length > 0) {
    await prisma.role.deleteMany({ where: { id: { in: createdRoleIds } } });
  }
  await prisma.$disconnect();
});

function getConfig(): Promise<CapturedConfig> {
  if (!captured.configFactory) {
    throw new Error("NextAuth config factory was not captured.");
  }
  return captured.configFactory();
}

describe("auth callbacks and gates", () => {
  it("enforces verified-email and allowed-domain checks in the signIn callback", async () => {
    const config = await getConfig();

    await expect(
      config.callbacks.signIn({
        account: null,
        profile: null,
      }),
    ).resolves.toBe(true);
    await expect(
      config.callbacks.signIn({
        account: { provider: "credentials" },
        profile: { email: "local@example.test", email_verified: false },
      }),
    ).resolves.toBe(true);

    vi.mocked(getSsoSettings).mockResolvedValue({
      ...defaultSsoSettings,
      allowedDomain: "example.test",
    });
    await expect(
      config.callbacks.signIn({
        account: { provider: "google" },
        profile: { email: "User@Example.Test", email_verified: true },
      }),
    ).resolves.toBe(true);
    await expect(
      config.callbacks.signIn({
        account: { provider: "google" },
        profile: { email: "user@example.test", email_verified: false },
      }),
    ).resolves.toBe(false);
    await expect(
      config.callbacks.signIn({
        account: { provider: "google" },
        profile: { email: "user@example.test", email_verified: "true" },
      }),
    ).resolves.toBe(false);
    await expect(
      config.callbacks.signIn({
        account: { provider: "google" },
        profile: { email: "user@evil.test", email_verified: true },
      }),
    ).resolves.toBe(false);
    await expect(
      config.callbacks.signIn({
        account: { provider: "google" },
        profile: { email_verified: true },
      }),
    ).resolves.toBe(false);
    await expect(
      config.callbacks.signIn({
        account: { provider: "oidc" },
        profile: { email: "user@example.test", email_verified: true },
      }),
    ).resolves.toBe(true);
    await expect(
      config.callbacks.signIn({
        account: { provider: "oidc" },
        profile: { email: "user@example.test", email_verified: false },
      }),
    ).resolves.toBe(false);
    await expect(
      config.callbacks.signIn({
        account: { provider: "microsoft-entra-id" },
        profile: { email: "user@example.test" },
      }),
    ).resolves.toBe(true);
    await expect(
      config.callbacks.signIn({
        account: { provider: "microsoft-entra-id" },
        profile: { email: "user@evil.test" },
      }),
    ).resolves.toBe(false);

    vi.mocked(getSsoSettings).mockResolvedValue(defaultSsoSettings);
    await expect(
      config.callbacks.signIn({
        account: { provider: "microsoft-entra-id" },
        profile: { email: "user@example.test" },
      }),
    ).resolves.toBe(false);
  });

  it("clears idle sessions and throttles lastActiveAt updates to one minute", async () => {
    const suffix = Date.now();
    const roleId = await createTestRole(["vendors:view"]);
    const email = `idle-session-${suffix}@example.test`;
    createdUserEmails.push(email);
    const user = await createUser({
      name: "Idle Session User",
      email,
      password: "valid-password-12345",
      roleId,
    });
    const config = await getConfig();
    const idleSince = new Date(Date.now() - 31 * 60_000);
    await prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: idleSince },
    });

    const idleToken = {
      id: user.id,
      roleId,
      sessionVersion: 0,
      picture: "https://idp.example.test/avatar.png",
    };
    const idleSession = await config.callbacks.session({
      session: {
        user: { image: "https://idp.example.test/avatar.png" },
      },
      token: idleToken,
    });
    expect(idleSession.user).toMatchObject({
      id: "",
      name: "",
      email: "",
      image: null,
      permissions: [],
    });
    expect(idleToken).not.toHaveProperty("id");
    expect(idleToken).not.toHaveProperty("picture");
    const afterIdle = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { lastActiveAt: true },
    });
    expect(afterIdle.lastActiveAt.getTime()).toBe(idleSince.getTime());

    const staleActive = new Date(Date.now() - 2 * 60_000);
    await prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: staleActive },
    });
    const activeSession = await config.callbacks.session({
      session: { user: {} },
      token: { id: user.id, roleId, sessionVersion: 0 },
    });
    expect(activeSession.user).toMatchObject({ id: user.id, email });
    const firstRefresh = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { lastActiveAt: true },
    });
    expect(firstRefresh.lastActiveAt.getTime()).toBeGreaterThan(
      staleActive.getTime(),
    );

    await config.callbacks.session({
      session: { user: {} },
      token: { id: user.id, roleId, sessionVersion: 0 },
    });
    const throttled = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { lastActiveAt: true },
    });
    expect(throttled.lastActiveAt.getTime()).toBe(
      firstRefresh.lastActiveAt.getTime(),
    );

    const olderThanThrottle = new Date(Date.now() - 61_000);
    await prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: olderThanThrottle },
    });
    await config.callbacks.session({
      session: { user: {} },
      token: { id: user.id, roleId, sessionVersion: 0 },
    });
    const secondRefresh = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { lastActiveAt: true },
    });
    expect(secondRefresh.lastActiveAt.getTime()).toBeGreaterThan(
      olderThanThrottle.getTime(),
    );
  });

  it("returns null so no session cookie is issued when SSO resolution fails", async () => {
    const config = await getConfig();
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
    const suffix = Date.now();
    const roleId = await createTestRole([]);
    const email = `sso-concurrent-${suffix}@example.test`;
    createdUserEmails.push(email);
    vi.mocked(getSsoSettings).mockResolvedValue({
      ...defaultSsoSettings,
      allowedDomain: "example.test",
      autoProvisionRoleId: roleId,
    });

    const config = await getConfig();
    const runJwt = () =>
      config.callbacks.jwt({
        token: {},
        account: {
          provider: "google",
          providerAccountId: `concurrent-${suffix}`,
          type: "oauth",
        },
        user: { email, name: "Concurrent SSO" },
      });
    const results = await Promise.all([runJwt(), runJwt()]);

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

  it("reads SSO provisioning settings through the transaction client", async () => {
    const suffix = Date.now();
    const roleId = await createTestRole([]);
    const email = `sso-tx-settings-${suffix}@example.test`;
    createdUserEmails.push(email);
    let receivedClient: unknown;
    vi.mocked(getSsoSettings).mockImplementation(async (client) => {
      receivedClient = client;
      return {
        ...defaultSsoSettings,
        allowedDomain: "example.test",
        autoProvisionRoleId: roleId,
      };
    });

    const config = await getConfig();
    const token = await config.callbacks.jwt({
      token: {},
      account: {
        provider: "google",
        providerAccountId: `tx-settings-${suffix}`,
        type: "oauth",
      },
      user: { email, name: "Transaction Settings SSO" },
    });

    expect(token).not.toBeNull();
    expect(receivedClient).toBeDefined();
    expect(receivedClient).not.toBe(prisma);
    expect(typeof (receivedClient as { $queryRaw?: unknown }).$queryRaw).toBe(
      "function",
    );
  });

  it("handles concurrent first sign-ins for the same OIDC identity atomically", async () => {
    const suffix = Date.now();
    const roleId = await createTestRole(["vendors:view"]);
    const email = `oidc-concurrent-${suffix}@example.test`;
    createdUserEmails.push(email);
    vi.mocked(getSsoSettings).mockResolvedValue({
      ...defaultSsoSettings,
      allowedDomain: "example.test",
      autoProvisionRoleId: roleId,
    });
    const config = await getConfig();
    const providerId = `concurrent-oidc-${suffix}`;
    const runJwt = () =>
      config.callbacks.jwt({
        token: {},
        account: { provider: "oidc", providerAccountId: providerId },
        user: { email, name: "Concurrent OIDC" },
      });
    const results = await Promise.all([runJwt(), runJwt()]);
    for (const result of results) {
      expect(result).not.toBeNull();
    }
    expect((results[0] as { id?: string }).id).toBe(
      (results[1] as { id?: string }).id,
    );
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    expect(
      await prisma.ssoIdentity.count({
        where: { provider: "oidc", providerId },
      }),
    ).toBe(1);
  });

  it("serializes OIDC provisioning against concurrent local user creation", async () => {
    const suffix = Date.now();
    const roleId = await createTestRole(["vendors:view"]);
    const email = `oidc-local-race-${suffix}@example.test`;
    createdUserEmails.push(email);
    vi.mocked(getSsoSettings).mockResolvedValue({
      ...defaultSsoSettings,
      allowedDomain: "example.test",
      autoProvisionRoleId: roleId,
    });
    const config = await getConfig();
    const providerId = `local-race-${suffix}`;
    const [localResult, jwtResult] = await Promise.all([
      createUser({
        name: "Concurrent Local",
        email,
        password: "valid-password-12345",
        roleId,
      }).then(
        () => ({ created: true }),
        () => ({ created: false }),
      ),
      config.callbacks.jwt({
        token: {},
        account: { provider: "oidc", providerAccountId: providerId },
        user: { email, name: "Concurrent OIDC" },
      }),
    ]);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const identityCount = await prisma.ssoIdentity.count({
      where: { provider: "oidc", providerId },
    });
    if (localResult.created) {
      expect(jwtResult).toBeNull();
      expect(user.passwordHash).not.toBe("");
      expect(identityCount).toBe(0);
    } else {
      expect(jwtResult).not.toBeNull();
      expect(user.passwordHash).toBe("");
      expect(identityCount).toBe(1);
    }
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  it("refuses to link an admin-configurable OIDC identity to an existing local account", async () => {
    const suffix = Date.now();
    const roleId = await createTestRole(["security:manage"]);
    const email = `oidc-takeover-${suffix}@example.test`;
    createdUserEmails.push(email);
    const user = await createUser({
      name: "Privileged Local User",
      email,
      password: "valid-password-12345",
      roleId,
    });
    vi.mocked(getSsoSettings).mockResolvedValue({
      ...defaultSsoSettings,
      allowedDomain: "example.test",
      autoProvisionRoleId: roleId,
    });
    const config = await getConfig();
    const providerId = `attacker-sub-${suffix}`;

    const token = await config.callbacks.jwt({
      token: {},
      account: {
        provider: "oidc",
        providerAccountId: providerId,
        type: "oidc",
      },
      user: { email, name: "Privileged Local User" },
    });

    expect(token).toBeNull();
    expect(
      await prisma.ssoIdentity.count({
        where: { userId: user.id, provider: "oidc", providerId },
      }),
    ).toBe(0);

    await prisma.ssoIdentity.create({
      data: { userId: user.id, provider: "oidc", providerId },
    });
    const linkedLogin = await config.callbacks.jwt({
      token: {},
      account: {
        provider: "oidc",
        providerAccountId: providerId,
        type: "oidc",
      },
      user: { email, name: "Privileged Local User" },
    });
    expect(linkedLogin).toMatchObject({ id: user.id });
  });

  it("rotates the session generation on each SSO login", async () => {
    const suffix = Date.now();
    const roleId = await createTestRole(["vendors:view"]);
    const email = `sso-rotate-${suffix}@example.test`;
    createdUserEmails.push(email);
    const user = await createUser({
      name: "SSO Rotation User",
      email,
      password: "valid-password-12345",
      roleId,
    });
    const providerId = `sso-rotate-${suffix}`;
    await prisma.ssoIdentity.create({
      data: { userId: user.id, provider: "google", providerId },
    });
    const config = await getConfig();
    const login = () =>
      config.callbacks.jwt({
        token: {},
        account: { provider: "google", providerAccountId: providerId },
        user: { email, name: "SSO Rotation User" },
      }) as Promise<{ id: string; sessionVersion: number }>;

    const first = await login();
    const second = await login();
    expect(second.sessionVersion).toBe(first.sessionVersion + 1);

    const oldSession = await config.callbacks.session({
      session: { user: {} },
      token: {
        id: first.id,
        roleId,
        sessionVersion: first.sessionVersion,
      },
    });
    expect(oldSession.user).toMatchObject({ id: "", permissions: [] });
    const currentSession = await config.callbacks.session({
      session: { user: {} },
      token: {
        id: second.id,
        roleId,
        sessionVersion: second.sessionVersion,
      },
    });
    expect(currentSession.user).toMatchObject({ id: user.id, email });
  });

  it("revokes the user's session when a JWT signs out", async () => {
    const suffix = Date.now();
    const roleId = await createTestRole(["vendors:view"]);
    const email = `signout-${suffix}@example.test`;
    createdUserEmails.push(email);
    const user = await createUser({
      name: "Sign Out User",
      email,
      password: "valid-password-12345",
      roleId,
    });
    const config = await getConfig();
    const before = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { sessionVersion: true },
    });
    const token = {
      id: user.id,
      roleId,
      sessionVersion: before.sessionVersion,
    };
    const activeSession = await config.callbacks.session({
      session: { user: {} },
      token: { ...token },
    });
    expect(activeSession.user.id).toBe(user.id);

    await config.events.signOut({ token });

    const after = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { sessionVersion: true },
    });
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
    const revokedSession = await config.callbacks.session({
      session: { user: {} },
      token: { ...token },
    });
    expect(revokedSession.user).toMatchObject({ id: "", permissions: [] });

    const nextLoginVersion = await rotateUserSessionVersion(user.id);
    await config.events.signOut({ token });
    await config.events.signOut({ token: { id: user.id, roleId } });
    await config.events.signOut({ token: {} });
    await config.events.signOut({ token: null });
    const unchanged = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { sessionVersion: true },
    });
    expect(unchanged.sessionVersion).toBe(nextLoginVersion);
  });

  it("authorizes valid credentials and rejects invalid or overlong passwords", async () => {
    const suffix = Date.now();
    const roleId = await createTestRole(["vendors:view"]);
    const email = `credentials-${suffix}@example.test`;
    createdUserEmails.push(email);
    const user = await createUser({
      name: "Credentials User",
      email,
      password: "valid-password-12345",
      roleId,
    });
    const config = await getConfig();
    const credentialsProvider = config.providers.find(
      (provider) => provider.id === "credentials",
    );
    const authorize = credentialsProvider?.options?.authorize;
    if (!authorize) throw new Error("Credentials authorize callback missing.");

    await expect(
      authorize({ email, password: "wrong-password" }, undefined),
    ).resolves.toBeNull();
    await expect(
      authorize({ email, password: "a".repeat(73) }, undefined),
    ).resolves.toBeNull();
    const firstLogin = await authorize(
      { email, password: "valid-password-12345" },
      undefined,
    );
    expect(firstLogin).toMatchObject({ id: user.id, email });
    await config.callbacks.jwt({
      token: {},
      user: firstLogin as Record<string, unknown>,
      account: { provider: "credentials" },
    });
    const normalLoginAudit = await prisma.auditLog.findFirst({
      where: { action: "LOGIN", entityId: user.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    expect(normalLoginAudit?.meta).toMatchObject({ provider: "credentials" });
    expect(normalLoginAudit?.meta).not.toHaveProperty("breakGlass");
    const firstToken = firstLogin as { sessionVersion: number };
    const freshSession = await config.callbacks.session({
      session: { user: {} },
      token: {
        id: user.id,
        roleId,
        sessionVersion: firstToken.sessionVersion,
      },
    });
    expect(freshSession.user).toMatchObject({ id: user.id, email });

    const secondLogin = await authorize(
      { email, password: "valid-password-12345" },
      undefined,
    );
    expect(secondLogin).toMatchObject({ id: user.id, email });
    const secondToken = secondLogin as { sessionVersion: number };
    expect(secondToken.sessionVersion).toBe(firstToken.sessionVersion + 1);

    const revokedToken = {
      id: user.id,
      roleId,
      sessionVersion: firstToken.sessionVersion,
      name: "Credentials User",
      email,
      picture: "https://idp.example.test/avatar.png",
    };
    const revokedSession = await config.callbacks.session({
      session: {
        user: { image: "https://idp.example.test/avatar.png" },
      },
      token: revokedToken,
    });
    expect(revokedSession.user).toMatchObject({
      id: "",
      name: "",
      email: "",
      image: null,
      permissions: [],
    });
    expect(revokedToken).not.toHaveProperty("id");
    expect(revokedToken).not.toHaveProperty("roleId");
    expect(revokedToken).not.toHaveProperty("picture");
    await expect(
      config.callbacks.jwt({ token: revokedToken }),
    ).resolves.toBeNull();
    const activeSession = await config.callbacks.session({
      session: { user: {} },
      token: {
        id: user.id,
        roleId,
        sessionVersion: secondToken.sessionVersion,
      },
    });
    expect(activeSession.user).toMatchObject({ id: user.id, email });
  });

  it("loads fresh profile fields in session and clears disabled sessions", async () => {
    const suffix = Date.now();
    const roleId = await createTestRole(["vendors:view"]);
    const email = `session-${suffix}@example.test`;
    createdUserEmails.push(email);
    const user = await createUser({
      name: "Session User",
      email,
      password: "valid-password-12345",
      roleId,
    });
    const config = await getConfig();

    const session = await config.callbacks.session({
      session: { user: {} },
      token: { id: user.id, roleId, sessionVersion: 0 },
    });
    expect(session.user).toMatchObject({
      id: user.id,
      name: "Session User",
      email,
      roleId,
      permissions: ["vendors:view"],
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { name: "Renamed User" },
    });
    const refreshed = await config.callbacks.session({
      session: { user: {} },
      token: { id: user.id, roleId, sessionVersion: 0 },
    });
    expect(refreshed.user.name).toBe("Renamed User");

    await prisma.user.update({
      where: { id: user.id },
      data: { disabled: true },
    });
    const disabledToken = {
      id: user.id,
      roleId,
      sessionVersion: 0,
      picture: "https://idp.example.test/avatar.png",
    };
    const cleared = await config.callbacks.session({
      session: {
        user: { image: "https://idp.example.test/avatar.png" },
      },
      token: disabledToken,
    });
    expect(cleared.user).toMatchObject({
      id: "",
      name: "",
      email: "",
      image: null,
      roleId: "",
      permissions: [],
    });
    expect(disabledToken).not.toHaveProperty("id");
    expect(disabledToken).not.toHaveProperty("picture");
    await expect(
      config.callbacks.jwt({ token: disabledToken }),
    ).resolves.toBeNull();
  });

  it("registers Microsoft Entra ID only with a pinned tenant issuer", async () => {
    const originalIssuer = process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
    try {
      vi.mocked(getSsoSettings).mockResolvedValue({
        ...defaultSsoSettings,
        entraIdEnabled: true,
        entraIdClientId: "entra-client",
        allowedDomain: "example.test",
      });
      vi.mocked(getSsoSecretConfigured).mockResolvedValue({
        ...defaultSecretStatus,
        entraId: true,
      });
      vi.mocked(getSsoSecrets).mockResolvedValue({
        entraId: "entra-secret",
        google: null,
        oidc: null,
      });

      process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER =
        "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0";
      const pinned = await getConfig();
      expect(
        pinned.providers.find(
          (provider) => provider.id === "microsoft-entra-id",
        )?.options?.issuer,
      ).toBe(
        "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0",
      );

      process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER =
        "https://login.microsoftonline.com/common/v2.0";
      const shared = await getConfig();
      expect(
        shared.providers.some(
          (provider) => provider.id === "microsoft-entra-id",
        ),
      ).toBe(false);

      delete process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
      const missing = await getConfig();
      expect(
        missing.providers.some(
          (provider) => provider.id === "microsoft-entra-id",
        ),
      ).toBe(false);
    } finally {
      if (originalIssuer === undefined) {
        delete process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
      } else {
        process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER = originalIssuer;
      }
    }
  });

  it("normalizes mixed-case pinned Entra issuers to canonical discovery form", async () => {
    const originalIssuer = process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
    try {
      vi.mocked(getSsoSettings).mockResolvedValue({
        ...defaultSsoSettings,
        entraIdEnabled: true,
        entraIdClientId: "entra-client",
        allowedDomain: "example.test",
      });
      vi.mocked(getSsoSecretConfigured).mockResolvedValue({
        ...defaultSecretStatus,
        entraId: true,
      });
      vi.mocked(getSsoSecrets).mockResolvedValue({
        entraId: "entra-secret",
        google: null,
        oidc: null,
      });
      process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER =
        "https://login.microsoftonline.com/ABCDEF01-2345-6789-ABCD-EF0123456789/v2.0/";
      const config = await getConfig();
      expect(
        config.providers.find(
          (provider) => provider.id === "microsoft-entra-id",
        )?.options?.issuer,
      ).toBe(
        "https://login.microsoftonline.com/abcdef01-2345-6789-abcd-ef0123456789/v2.0",
      );
    } finally {
      if (originalIssuer === undefined) {
        delete process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
      } else {
        process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER = originalIssuer;
      }
    }
  });

  it("registers custom OIDC only with a valid public HTTPS issuer", async () => {
    vi.mocked(getSsoSecretConfigured).mockResolvedValue({
      entraId: false,
      google: false,
      oidc: true,
    });
    vi.mocked(getSsoSecrets).mockResolvedValue({
      entraId: null,
      google: null,
      oidc: "oidc-secret",
    });
    vi.mocked(getSsoSettings).mockResolvedValue({
      ...defaultSsoSettings,
      oidcEnabled: true,
      oidcClientId: "oidc-client",
      oidcIssuer: "https://idp.example.test/realms/main",
      oidcName: "Custom SSO",
    });
    const valid = await getConfig();
    const oidcProvider = valid.providers.find(
      (provider) => provider.id === "oidc",
    );
    expect(oidcProvider?.issuer).toBe("https://idp.example.test/realms/main");
    const guardedFetch = oidcProvider?.[captured.customFetch];
    expect(guardedFetch).toBeTypeOf("function");
    await expect(
      (guardedFetch as typeof fetch)("https://127.0.0.1/discovery"),
    ).rejects.toThrow("publicOnly");

    vi.mocked(getSsoSettings).mockResolvedValue({
      ...defaultSsoSettings,
      oidcEnabled: true,
      oidcClientId: "oidc-client",
      oidcIssuer: "http://127.0.0.1/realms/main",
    });
    const invalid = await getConfig();
    expect(invalid.providers.some((provider) => provider.id === "oidc")).toBe(
      false,
    );
  });

  it("requires a valid single-use break-glass token when local auth is disabled", async () => {
    const originalIssuer = process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
    process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER =
      "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0";
    try {
      const suffix = Date.now();
      const roleId = await createTestRole(["vendors:view"]);
      const email = `break-glass-${suffix}@example.test`;
      createdUserEmails.push(email);
      const user = await createUser({
        name: "Break Glass User",
        email,
        password: "valid-password-12345",
        roleId,
      });
      vi.mocked(getSsoSettings).mockResolvedValue({
        ...defaultSsoSettings,
        entraIdEnabled: true,
        entraIdClientId: "entra-client",
        allowedDomain: "example.test",
        disableLocalAuth: true,
      });
      vi.mocked(getSsoSecretConfigured).mockResolvedValue({
        ...defaultSecretStatus,
        entraId: true,
      });
      const config = await getConfig();
      const authorize = config.providers.find(
        (provider) => provider.id === "credentials",
      )?.options?.authorize;
      if (!authorize) throw new Error("Credentials authorize missing.");

      await expect(
        authorize({ email, password: "valid-password-12345" }, undefined),
      ).resolves.toBeNull();
      vi.mocked(consumeBreakGlassToken).mockResolvedValueOnce(false);
      await expect(
        authorize(
          {
            email,
            password: "valid-password-12345",
            breakGlassToken: "bad-token",
          },
          undefined,
        ),
      ).resolves.toBeNull();
      vi.mocked(consumeBreakGlassToken).mockResolvedValueOnce(true);
      const breakGlassLogin = await authorize(
        {
          email,
          password: "valid-password-12345",
          breakGlassToken: "good-token",
        },
        undefined,
      );
      expect(breakGlassLogin).toMatchObject({
        id: user.id,
        email,
        breakGlass: true,
      });
      await config.callbacks.jwt({
        token: {},
        user: breakGlassLogin as Record<string, unknown>,
        account: { provider: "credentials" },
      });
      const breakGlassAudit = await prisma.auditLog.findFirst({
        where: { action: "LOGIN", entityId: user.id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      expect(breakGlassAudit?.meta).toMatchObject({
        provider: "credentials",
        breakGlass: true,
      });
    } finally {
      if (originalIssuer === undefined) {
        delete process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
      } else {
        process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER = originalIssuer;
      }
    }
  });

  it("rate-limits credentials callback requests per client IP", async () => {
    const suffix = Date.now();
    const roleId = await createTestRole(["vendors:view"]);
    const email = `callback-limit-${suffix}@example.test`;
    createdUserEmails.push(email);
    await createUser({
      name: "Callback Limit User",
      email,
      password: "valid-password-12345",
      roleId,
    });
    vi.mocked(getAssessmentSettings).mockResolvedValue({
      loginRateLimitPerMin: 1,
      sessionTimeoutMinutes: 30,
    } as never);
    const config = await getConfig();
    const authorize = config.providers.find(
      (provider) => provider.id === "credentials",
    )?.options?.authorize;
    if (!authorize) throw new Error("Credentials authorize missing.");

    await expect(
      authorize({ email, password: "valid-password-12345" }, undefined),
    ).resolves.toMatchObject({ email });
    await expect(
      authorize({ email, password: "valid-password-12345" }, undefined),
    ).resolves.toBeNull();
  });

  it("gates routes by session permissions and redirects to the landing page", async () => {
    captured.auth.mockResolvedValueOnce(null);
    await expect(getCurrentUser()).resolves.toBeNull();
    await expect(requireUser()).rejects.toThrow("REDIRECT:/login");

    const session = {
      user: {
        id: "user-1",
        name: "Gate User",
        email: "gate@example.test",
        roleId: "role-1",
        roleName: "Custom",
        permissions: ["vendors:view"],
      },
    };
    captured.auth.mockResolvedValueOnce(session);
    await expect(requirePermission("vendors:view")).resolves.toMatchObject({
      id: "user-1",
    });
    captured.auth.mockResolvedValueOnce(session);
    await expect(requirePermission("settings:manage")).rejects.toThrow(
      "REDIRECT:/dashboard",
    );

    captured.auth.mockResolvedValueOnce(session);
    await expect(
      requireAnyPermission(["vendors:view", "settings:manage"]),
    ).resolves.toMatchObject({ id: "user-1" });
    captured.auth.mockResolvedValueOnce(session);
    await expect(requireAnyPermission(["settings:manage"])).rejects.toThrow(
      "REDIRECT:/dashboard",
    );
  });
});
