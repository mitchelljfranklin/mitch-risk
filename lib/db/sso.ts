import { type Prisma } from "../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { lockUserEmail } from "@/lib/db/users";
import { isPrismaUniqueConstraintError } from "@/lib/prisma-errors";
import { getSsoSettings } from "@/lib/settings";
import {
  canLinkSsoIdentityByEmail,
  canProvisionUnknownSsoUser,
  getEntraIdTenantIssuerFromEnv,
} from "@/lib/sso-policy";

async function resolveProvisionRoleId(
  client: Prisma.TransactionClient,
  autoProvisionRoleId: string | null,
): Promise<string | null> {
  if (!autoProvisionRoleId) {
    return null;
  }

  const role = await client.role.findUnique({
    where: { id: autoProvisionRoleId },
    select: { id: true },
  });
  return role?.id ?? null;
}

export async function resolveSsoUser(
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
        const ssoSettings = await getSsoSettings(tx);
        if (!canProvisionUnknownSsoUser(ssoSettings)) {
          return null;
        }
        if (
          provider === "microsoft-entra-id" &&
          getEntraIdTenantIssuerFromEnv() === null
        ) {
          return null;
        }

        const provisionRoleId = await resolveProvisionRoleId(
          tx,
          ssoSettings.autoProvisionRoleId,
        );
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
    if (!isPrismaUniqueConstraintError(error)) {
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
      if (!isPrismaUniqueConstraintError(identityError)) {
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
