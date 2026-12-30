import { randomUUID } from "node:crypto";

import {
  claimExpiredSchedulerLeaseRecord,
  createSchedulerLeaseRecord,
  releaseSchedulerLeaseRecord,
  renewSchedulerLeaseRecord,
} from "@/lib/db/scheduler-leases";
import { isPrismaUniqueConstraintError } from "@/lib/prisma-errors";

const SCHEDULER_LEASE_ID = "scheduler";

export const SCHEDULER_LEASE_TTL_MS = 10 * 60 * 1000;
export const SCHEDULER_LEASE_RENEW_MS = 2 * 60 * 1000;

export type SchedulerLease = {
  ownerToken: string;
  expiresAt: Date;
};

export async function tryAcquireSchedulerLease(): Promise<SchedulerLease | null> {
  const ownerToken = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SCHEDULER_LEASE_TTL_MS);

  const claimed = await claimExpiredSchedulerLeaseRecord({
    id: SCHEDULER_LEASE_ID,
    ownerToken,
    now,
    expiresAt,
  });
  if (claimed) {
    return { ownerToken, expiresAt };
  }

  try {
    await createSchedulerLeaseRecord({
      id: SCHEDULER_LEASE_ID,
      ownerToken,
      expiresAt,
    });
    return { ownerToken, expiresAt };
  } catch (error: unknown) {
    if (isPrismaUniqueConstraintError(error)) {
      return null;
    }
    throw error;
  }
}

export async function renewSchedulerLease(
  ownerToken: string,
): Promise<Date | null> {
  const expiresAt = new Date(Date.now() + SCHEDULER_LEASE_TTL_MS);
  const renewed = await renewSchedulerLeaseRecord({
    id: SCHEDULER_LEASE_ID,
    ownerToken,
    expiresAt,
  });
  return renewed ? expiresAt : null;
}

export async function releaseSchedulerLease(ownerToken: string): Promise<void> {
  await releaseSchedulerLeaseRecord({
    id: SCHEDULER_LEASE_ID,
    ownerToken,
  });
}
