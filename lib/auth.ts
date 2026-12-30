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
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import { resolveLandingPath } from "@/lib/landing";
import {
  getUserSessionState,
  markUserActive,
  revokeUserSession,
  rotateUserSessionVersion,
  verifyUserCredentials,
} from "@/lib/db/users";
import { getRole } from "@/lib/db/roles";
import { resolveSsoUser } from "@/lib/db/sso";
import { createPublicHttpsFetch } from "@/lib/public-fetch";
import { rateLimit } from "@/lib/rate-limit";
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
    const role = await getRole(roleId);
    return {
      name: role?.name ?? "",
      permissions: role?.permissions ?? [],
    };
  },
);

type LoginAuditMeta = {
  provider: string;
  ip: string;
  userAgent: string;
  breakGlass?: true;
};

async function getLoginAuditMeta(
  provider: string,
  options: { breakGlass?: boolean } = {},
): Promise<LoginAuditMeta> {
  const breakGlass = options.breakGlass === true;
  try {
    const requestHeaders = await headers();
    const metadata: LoginAuditMeta = {
      provider,
      ip: getClientIp(requestHeaders),
      userAgent: (requestHeaders.get("user-agent") ?? "").slice(0, 512),
    };
    if (breakGlass) metadata.breakGlass = true;
    return metadata;
  } catch (error: unknown) {
    console.error(
      "[auth] login audit metadata unavailable:",
      error instanceof Error ? error.message : String(error),
    );
    return breakGlass
      ? { provider, ip: "unknown", userAgent: "", breakGlass: true }
      : { provider, ip: "unknown", userAgent: "" };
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
          let breakGlassUsed = false;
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
            breakGlassUsed = true;
          }

          const sessionVersion = await rotateUserSessionVersion(user.id);
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            roleId: user.roleId,
            sessionVersion,
            breakGlass: breakGlassUsed,
          };
        },
      }),
      ...ssoProviders,
    ],
    events: {
      signOut: async (event) => {
        if (!("token" in event)) {
          return;
        }
        const userId = event.token?.id;
        const sessionVersion = event.token?.sessionVersion;
        if (
          typeof userId === "string" &&
          userId.length > 0 &&
          typeof sessionVersion === "number" &&
          Number.isInteger(sessionVersion)
        ) {
          await revokeUserSession(userId, sessionVersion);
        }
      },
    },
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
        if (
          !account &&
          !user?.id &&
          (!token.id || typeof token.id !== "string")
        ) {
          return null;
        }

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
          await logAuditBestEffort(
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
          await logAuditBestEffort(
            user.id,
            AUDIT_ACTIONS.LOGIN,
            "User",
            user.id,
            await getLoginAuditMeta("credentials", {
              breakGlass: user.breakGlass === true,
            }),
          );
        }

        return token;
      },

      session: async ({ session, token }) => {
        const clearSession = () => {
          session.user.id = "";
          session.user.name = "";
          session.user.email = "";
          session.user.image = null;
          session.user.roleId = "";
          session.user.roleName = "";
          session.user.permissions = [];
          delete token.id;
          delete token.roleId;
          delete token.sessionVersion;
          delete token.name;
          delete token.email;
          delete token.picture;
          delete token.sub;
          return session;
        };

        if (typeof token.id === "string") {
          session.user.id = token.id;

          const dbUser = await getUserSessionState(token.id);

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
