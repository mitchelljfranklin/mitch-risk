import NextAuth, { customFetch } from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import MicrosoftEntraId from "next-auth/providers/microsoft-entra-id";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import "@/lib/env";
import { getClientIp } from "@/lib/client-ip";
import { AUDIT_ACTIONS, logAudit } from "@/lib/db/audit";
import { resolveLandingPath } from "@/lib/landing";
import {
  lockUserEmail,
  markUserActive,
  rotateUserSessionVersion,
  verifyUserCredentials,
} from "@/lib/db/users";
import { prisma } from "@/lib/prisma";
import { createPublicHttpsFetch } from "@/lib/public-fetch";
import { rateLimit } from "@/lib/rate-limit";
import { Prisma } from "../prisma/generated/prisma/client";
import { credentialsSchema } from "@/lib/schemas/auth";
import {
  type Permission,
  hasPermission as permissionInList,
} from "@/lib/permissions";
import {
  consumeBreakGlassToken,
  getAssessmentSettings,
  getSsoSecretConfigured,
  getSsoSecrets,
  getSsoSettings,
} from "@/lib/settings";
import { isSessionActive, isSessionIdle } from "@/lib/session";
import {
  canLinkSsoIdentityByEmail,
  canProvisionUnknownSsoUser,
  emailMatchesAllowedDomain,
  getEntraIdTenantIssuerFromEnv,
  isEntraIdConfigured,
  isGoogleConfigured,
  isLocalAuthDisabled,
  isOidcConfigured,
  isVerifiedSsoEmail,
} from "@/lib/sso-policy";

export const getRolePermissions = cache(
  async (roleId: string): Promise<{ name: string; permissions: string[] }> => {
    const role = await prisma.role.findUnique({
      where: { id: roleId },
      select: { name: true, permissions: true },
    });
    return {
      name: role?.name ?? "",
      permissions: role?.permissions ?? [],
    };
  },
);

async function resolveProvisionRoleId(): Promise<string | null> {
  const ssoSettings = await getSsoSettings();
  if (!ssoSettings.autoProvisionRoleId) {
    return null;
  }

  const role = await prisma.role.findUnique({
    where: { id: ssoSettings.autoProvisionRoleId },
    select: { id: true },
  });
  return role?.id ?? null;
}

type LoginAuditMeta = {
  provider: string;
  ip: string;
  userAgent: string;
};

async function getLoginAuditMeta(provider: string): Promise<LoginAuditMeta> {
  try {
    const requestHeaders = await headers();
    return {
      provider,
      ip: getClientIp(requestHeaders),
      userAgent: (requestHeaders.get("user-agent") ?? "").slice(0, 512),
    };
  } catch (error: unknown) {
    console.error(
      "[auth] login audit metadata unavailable:",
      error instanceof Error ? error.message : String(error),
    );
    return { provider, ip: "unknown", userAgent: "" };
  }
}

async function buildSsoProviders(): Promise<Provider[]> {
  const [ssoSettings, ssoSecrets] = await Promise.all([
    getSsoSettings(),
    getSsoSecrets(),
  ]);
  const secretStatus = {
    entraId: Boolean(ssoSecrets.entraId),
    google: Boolean(ssoSecrets.google),
    oidc: Boolean(ssoSecrets.oidc),
  };
  const providers: Provider[] = [];
  const entraIdIssuer = getEntraIdTenantIssuerFromEnv();

  if (
    entraIdIssuer &&
    ssoSecrets.entraId &&
    isEntraIdConfigured(ssoSettings, secretStatus, {
      entraIdTenantPinned: true,
    })
  ) {
    providers.push(
      MicrosoftEntraId({
        clientId: ssoSettings.entraIdClientId,
        clientSecret: ssoSecrets.entraId,
        issuer: entraIdIssuer,
      }),
    );
  }

  if (ssoSecrets.google && isGoogleConfigured(ssoSettings, secretStatus)) {
    providers.push(
      Google({
        clientId: ssoSettings.googleClientId,
        clientSecret: ssoSecrets.google,
      }),
    );
  }

  if (ssoSecrets.oidc && isOidcConfigured(ssoSettings, secretStatus)) {
    providers.push({
      id: "oidc",
      name: ssoSettings.oidcName || "SSO",
      type: "oidc",
      issuer: ssoSettings.oidcIssuer.trim(),
      clientId: ssoSettings.oidcClientId.trim(),
      clientSecret: ssoSecrets.oidc,
      [customFetch]: createPublicHttpsFetch(),
      profile: (profile: Record<string, unknown>) => ({
        id: String(profile.sub ?? ""),
        name: String(profile.name ?? profile.preferred_username ?? ""),
        email: String(profile.email ?? ""),
        image: null,
        roleId: "",
      }),
    });
  }

  return providers;
}

export const { handlers, auth, signIn, signOut } = NextAuth(async () => {
  const ssoProviders = await buildSsoProviders();

  return {
    trustHost: true,
    session: { strategy: "jwt" },
    pages: { signIn: "/login" },
    providers: [
      Credentials({
        credentials: {
          email: { label: "Email", type: "email" },
          password: { label: "Password", type: "password" },
          breakGlassToken: { label: "Break-glass token", type: "hidden" },
        },
        authorize: async (rawCredentials, request) => {
          const clientIp = request?.headers
            ? getClientIp(request.headers)
            : "unknown";
          // Honour the same admin-configured login throttle as the login form,
          // so the direct-callback path can't be used to bypass it.
          const { loginRateLimitPerMin } = await getAssessmentSettings();
          if (
            !rateLimit("credentials-callback", clientIp, loginRateLimitPerMin)
          ) {
            return null;
          }

          const parsed = credentialsSchema.safeParse(rawCredentials);
          if (!parsed.success) {
            return null;
          }

          const user = await verifyUserCredentials(
            parsed.data.email,
            parsed.data.password,
          );
          if (!user || user.disabled) {
            return null;
          }

          const ssoSettings = await getSsoSettings();
          const ssoSecrets = await getSsoSecretConfigured();
          if (
            isLocalAuthDisabled(ssoSettings, ssoSecrets, {
              entraIdTenantPinned: getEntraIdTenantIssuerFromEnv() !== null,
            })
          ) {
            const breakGlassToken =
              typeof rawCredentials?.breakGlassToken === "string"
                ? rawCredentials.breakGlassToken
                : "";
            if (
              !breakGlassToken ||
              !(await consumeBreakGlassToken(breakGlassToken))
            ) {
              return null;
            }
          }

          const sessionVersion = await rotateUserSessionVersion(user.id);
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            roleId: user.roleId,
            sessionVersion,
          };
        },
      }),
      ...ssoProviders,
    ],
    callbacks: {
      signIn: async ({ account, profile }) => {
        if (!account || account.provider === "credentials") {
          return true;
        }

        const profileRecord = (profile ?? {}) as Record<string, unknown>;
        const email =
          typeof profileRecord.email === "string"
            ? profileRecord.email.trim().toLowerCase()
            : "";
        if (!email) {
          return false;
        }

        const ssoSettings = await getSsoSettings();
        if (!emailMatchesAllowedDomain(email, ssoSettings.allowedDomain)) {
          return false;
        }

        return isVerifiedSsoEmail({
          provider: account.provider,
          emailVerified: profileRecord.email_verified,
          allowedDomain: ssoSettings.allowedDomain,
        });
      },

      jwt: async ({ token, user, account }) => {
        if (account && account.provider !== "credentials") {
          const localUser = await resolveSsoUser(
            account.provider,
            account.providerAccountId,
            (user.email ?? "").trim().toLowerCase(),
            user.name ?? user.email ?? "",
          );

          if (!localUser) {
            return null;
          }
          const sessionVersion = await rotateUserSessionVersion(localUser.id);
          token.id = localUser.id;
          token.roleId = localUser.roleId;
          token.sessionVersion = sessionVersion;
          await markUserActive(localUser.id);
          await logAudit(
            localUser.id,
            AUDIT_ACTIONS.LOGIN,
            "User",
            localUser.id,
            await getLoginAuditMeta(account.provider),
          );
          return token;
        }

        if (user?.id) {
          token.id = user.id;
          token.roleId = user.roleId;
          token.sessionVersion = user.sessionVersion ?? 0;
          await markUserActive(user.id);
          await logAudit(
            user.id,
            AUDIT_ACTIONS.LOGIN,
            "User",
            user.id,
            await getLoginAuditMeta("credentials"),
          );
        }

        return token;
      },

      session: async ({ session, token }) => {
        const clearSession = () => {
          session.user.id = "";
          session.user.name = "";
          session.user.email = "";
          session.user.roleId = "";
          session.user.roleName = "";
          session.user.permissions = [];
          return session;
        };

        if (typeof token.id === "string") {
          session.user.id = token.id;

          const dbUser = await prisma.user.findUnique({
            where: { id: token.id },
            select: {
              disabled: true,
              roleId: true,
              sessionVersion: true,
              lastActiveAt: true,
              name: true,
              email: true,
            },
          });

          if (
            !dbUser ||
            !isSessionActive({
              dbUser,
              tokenSessionVersion: token.sessionVersion,
            })
          ) {
            return clearSession();
          }

          session.user.name = dbUser.name;
          session.user.email = dbUser.email;

          const { sessionTimeoutMinutes } = await getAssessmentSettings();
          if (
            isSessionIdle({
              lastActiveAt: dbUser.lastActiveAt,
              timeoutMinutes: sessionTimeoutMinutes,
            })
          ) {
            return clearSession();
          }

          if (
            sessionTimeoutMinutes > 0 &&
            Date.now() - dbUser.lastActiveAt.getTime() >= 60_000
          ) {
            await markUserActive(token.id);
          }

          token.roleId = dbUser.roleId;
        }

        if (typeof token.roleId === "string" && token.roleId.length > 0) {
          const role = await getRolePermissions(token.roleId);
          session.user.roleId = token.roleId;
          session.user.roleName = role.name;
          session.user.permissions = role.permissions;
        } else {
          session.user.roleId = "";
          session.user.roleName = "";
          session.user.permissions = [];
        }

        return session;
      },
    },
  };
});

async function resolveSsoUser(
  provider: string,
  providerAccountId: string,
  email: string,
  name: string,
): Promise<{ id: string; roleId: string; sessionVersion: number } | null> {
  const normalizedEmail = email.trim().toLowerCase();
  try {
    return await prisma.$transaction(async (tx) => {
      await lockUserEmail(tx, normalizedEmail);
      const existing = await tx.ssoIdentity.findUnique({
        where: {
          provider_providerId: { provider, providerId: providerAccountId },
        },
        include: { user: true },
      });

      if (existing) {
        if (existing.user.disabled) {
          return null;
        }
        return {
          id: existing.user.id,
          roleId: existing.user.roleId,
          sessionVersion: existing.user.sessionVersion,
        };
      }

      let localUser = await tx.user.findUnique({
        where: { email: normalizedEmail },
      });
      const localUserPreexisted = Boolean(localUser);

      if (localUser?.disabled) {
        return null;
      }
      if (localUser && !canLinkSsoIdentityByEmail(provider)) {
        return null;
      }

      if (!localUser) {
        const ssoSettings = await getSsoSettings();
        if (!canProvisionUnknownSsoUser(ssoSettings)) {
          return null;
        }
        if (
          provider === "microsoft-entra-id" &&
          getEntraIdTenantIssuerFromEnv() === null
        ) {
          return null;
        }

        const provisionRoleId = await resolveProvisionRoleId();
        if (!provisionRoleId) {
          return null;
        }
        localUser = await tx.user.create({
          data: {
            email: normalizedEmail,
            name,
            passwordHash: "",
            roleId: provisionRoleId,
          },
        });
      }

      if (!localUser || localUser.disabled) {
        return null;
      }
      if (localUserPreexisted && !canLinkSsoIdentityByEmail(provider)) {
        return null;
      }

      await tx.ssoIdentity.create({
        data: {
          userId: localUser.id,
          provider,
          providerId: providerAccountId,
        },
      });

      return {
        id: localUser.id,
        roleId: localUser.roleId,
        sessionVersion: localUser.sessionVersion,
      };
    });
  } catch (error: unknown) {
    if (
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== "P2002"
    ) {
      throw error;
    }

    const racedIdentity = await prisma.ssoIdentity.findUnique({
      where: {
        provider_providerId: { provider, providerId: providerAccountId },
      },
      include: { user: true },
    });
    if (racedIdentity) {
      if (racedIdentity.user.disabled) return null;
      return {
        id: racedIdentity.user.id,
        roleId: racedIdentity.user.roleId,
        sessionVersion: racedIdentity.user.sessionVersion,
      };
    }

    const racedUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (!racedUser || racedUser.disabled) return null;
    if (!canLinkSsoIdentityByEmail(provider)) return null;

    try {
      await prisma.ssoIdentity.create({
        data: {
          userId: racedUser.id,
          provider,
          providerId: providerAccountId,
        },
      });
    } catch (identityError: unknown) {
      if (
        !(identityError instanceof Prisma.PrismaClientKnownRequestError) ||
        identityError.code !== "P2002"
      ) {
        throw identityError;
      }
      const identityAfterRace = await prisma.ssoIdentity.findUnique({
        where: {
          provider_providerId: { provider, providerId: providerAccountId },
        },
        include: { user: true },
      });
      if (!identityAfterRace || identityAfterRace.user.disabled) return null;
      return {
        id: identityAfterRace.user.id,
        roleId: identityAfterRace.user.roleId,
        sessionVersion: identityAfterRace.user.sessionVersion,
      };
    }

    return {
      id: racedUser.id,
      roleId: racedUser.roleId,
      sessionVersion: racedUser.sessionVersion,
    };
  }
}

export async function getCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) {
    return null;
  }
  return session.user;
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

export async function requirePermission(permission: Permission) {
  const user = await requireUser();
  if (!permissionInList(user.permissions, permission)) {
    redirect(resolveLandingPath(user.permissions));
  }
  return user;
}

export async function requireAnyPermission(permissions: Permission[]) {
  const user = await requireUser();
  const allowed = permissions.some((permission) =>
    permissionInList(user.permissions, permission),
  );
  if (!allowed) {
    redirect(resolveLandingPath(user.permissions));
  }
  return user;
}
