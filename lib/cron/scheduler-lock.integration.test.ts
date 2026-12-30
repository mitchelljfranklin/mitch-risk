import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  releaseSchedulerLease,
  renewSchedulerLease,
  tryAcquireSchedulerLease,
} from "@/lib/cron/scheduler-lock";
import { prisma } from "@/lib/prisma";

const LEASE_ID = "scheduler";

async function clearLease(): Promise<void> {
  await prisma.schedulerLease.deleteMany({ where: { id: LEASE_ID } });
}

beforeEach(clearLease);

afterAll(async () => {
  await clearLease();
  await prisma.$disconnect();
});

describe("scheduler lease (integration)", () => {
  it("allows only one owner at a time and releases the lease", async () => {
    const firstOwner = await tryAcquireSchedulerLease();
    expect(firstOwner).toBeTruthy();
    expect(firstOwner?.expiresAt).toBeInstanceOf(Date);

    await expect(tryAcquireSchedulerLease()).resolves.toBeNull();
    await expect(
      Promise.all([tryAcquireSchedulerLease(), tryAcquireSchedulerLease()]),
    ).resolves.toEqual([null, null]);

    await releaseSchedulerLease(firstOwner!.ownerToken);
    const nextOwner = await tryAcquireSchedulerLease();
    expect(nextOwner).toBeTruthy();
    await releaseSchedulerLease(nextOwner!.ownerToken);
  });

  it("grants a single winner when concurrent callers create the first lease", async () => {
    const results = await Promise.all([
      tryAcquireSchedulerLease(),
      tryAcquireSchedulerLease(),
      tryAcquireSchedulerLease(),
    ]);
    const winners = results.filter((lease) => lease !== null);
    expect(winners).toHaveLength(1);
    await releaseSchedulerLease(winners[0]!.ownerToken);
  });

  it("takes over an expired lease without letting the old owner release it", async () => {
    const originalOwner = await tryAcquireSchedulerLease();
    expect(originalOwner).toBeTruthy();
    await prisma.schedulerLease.update({
      where: { id: LEASE_ID },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const newOwner = await tryAcquireSchedulerLease();
    expect(newOwner).toBeTruthy();
    expect(newOwner?.ownerToken).not.toBe(originalOwner?.ownerToken);

    await releaseSchedulerLease(originalOwner!.ownerToken);
    await expect(tryAcquireSchedulerLease()).resolves.toBeNull();

    await releaseSchedulerLease(newOwner!.ownerToken);
    await expect(tryAcquireSchedulerLease()).resolves.toBeTruthy();
  });

  it("renews only with the current owner token and returns the stored expiry", async () => {
    const owner = await tryAcquireSchedulerLease();
    expect(owner).toBeTruthy();
    const before = await prisma.schedulerLease.findUniqueOrThrow({
      where: { id: LEASE_ID },
      select: { expiresAt: true },
    });

    await expect(renewSchedulerLease("wrong-owner")).resolves.toBeNull();
    const renewedExpiry = await renewSchedulerLease(owner!.ownerToken);
    expect(renewedExpiry).toBeInstanceOf(Date);
    const after = await prisma.schedulerLease.findUniqueOrThrow({
      where: { id: LEASE_ID },
      select: { expiresAt: true },
    });
    expect(after.expiresAt).toEqual(renewedExpiry);
    expect(after.expiresAt.getTime()).toBeGreaterThan(
      before.expiresAt.getTime(),
    );

    await releaseSchedulerLease(owner!.ownerToken);
    await expect(renewSchedulerLease(owner!.ownerToken)).resolves.toBeNull();
  });
});
