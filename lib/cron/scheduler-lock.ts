import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { Prisma } from "../../prisma/generated/prisma/client";

const SCHEDULER_LEASE_ID = "scheduler";

export const SCHEDULER_LEASE_TTL_MS = 10 * 60 * 1000;
export const SCHEDULER_LEASE_RENEW_MS = 2 * 60 * 1000;

export async function tryAcquireSchedulerLease(): Promise<string | null> {
  const ownerToken = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SCHEDULER_LEASE_TTL_MS);

  const claimed = await prisma.schedulerLease.updateMany({
    where: {
      id: SCHEDULER_LEASE_ID,
      expiresAt: { lte: now },
    },
    data: { ownerToken, expiresAt },
  });
  if (claimed.count > 0) {
    return ownerToken;
  }

  try {
    await prisma.schedulerLease.create({
      data: {
        id: SCHEDULER_LEASE_ID,
        ownerToken,
        expiresAt,
      },
    });
    return ownerToken;
  } catch (error: unknown) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return null;
    }
    throw error;
  }
}

export async function renewSchedulerLease(
  ownerToken: string,
): Promise<boolean> {
  const expiresAt = new Date(Date.now() + SCHEDULER_LEASE_TTL_MS);
  const renewed = await prisma.schedulerLease.updateMany({
    where: {
      id: SCHEDULER_LEASE_ID,
      ownerToken,
    },
    data: { expiresAt },
  });
  return renewed.count > 0;
}

export async function releaseSchedulerLease(ownerToken: string): Promise<void> {
  await prisma.schedulerLease.updateMany({
    where: {
      id: SCHEDULER_LEASE_ID,
      ownerToken,
    },
    data: { ownerToken: "", expiresAt: new Date(0) },
  });
}
