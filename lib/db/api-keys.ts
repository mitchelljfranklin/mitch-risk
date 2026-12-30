import { type Prisma } from "../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export function listApiKeysForAdmin() {
  return prisma.apiKey.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      name: true,
      prefix: true,
      disabled: true,
      expiresAt: true,
      lastUsedAt: true,
      requestCount: true,
      allowedIps: true,
      rateLimitPerMin: true,
      permissions: true,
      createdAt: true,
      creator: {
        select: {
          role: {
            select: { permissions: true },
          },
        },
      },
    },
  });
}

export function getApiKeyPermissionsContext(id: string) {
  return prisma.apiKey.findUnique({
    where: { id },
    select: {
      permissions: true,
      creator: {
        select: {
          role: { select: { permissions: true } },
        },
      },
    },
  });
}

export function getApiKeyDeletionContext(id: string) {
  return prisma.apiKey.findUnique({
    where: { id },
    select: {
      name: true,
      permissions: true,
      creator: {
        select: {
          role: { select: { permissions: true } },
        },
      },
    },
  });
}

export function createApiKey(
  data: Prisma.ApiKeyUncheckedCreateInput,
): Promise<{ id: string }> {
  return prisma.apiKey.create({
    data,
    select: { id: true },
  });
}

export async function setApiKeyDisabled(
  id: string,
  disabled: boolean,
): Promise<number> {
  const updated = await prisma.apiKey.updateMany({
    where: { id },
    data: { disabled },
  });
  return updated.count;
}

export async function deleteApiKeyRecord(id: string): Promise<number> {
  const deleted = await prisma.apiKey.deleteMany({ where: { id } });
  return deleted.count;
}

export function recordApiKeyUsage(id: string): Promise<unknown> {
  return prisma.apiKey.update({
    where: { id },
    data: { lastUsedAt: new Date(), requestCount: { increment: 1 } },
  });
}

export function findActiveApiKeysByPrefix(keyPrefix: string) {
  return prisma.apiKey.findMany({
    where: { keyPrefix, disabled: false },
    include: {
      creator: {
        select: {
          id: true,
          disabled: true,
          role: { select: { permissions: true } },
        },
      },
    },
  });
}
