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

    await expect(tryAcquireSchedulerLease()).resolves.toBeNull();
    await expect(
      Promise.all([tryAcquireSchedulerLease(), tryAcquireSchedulerLease()]),
    ).resolves.toEqual([null, null]);

    await releaseSchedulerLease(firstOwner!);
    const nextOwner = await tryAcquireSchedulerLease();
    expect(nextOwner).toBeTruthy();
    await releaseSchedulerLease(nextOwner!);
  });

  it("grants a single winner when concurrent callers create the first lease", async () => {
    const results = await Promise.all([
      tryAcquireSchedulerLease(),
      tryAcquireSchedulerLease(),
      tryAcquireSchedulerLease(),
    ]);
    const winners = results.filter((token) => token !== null);
    expect(winners).toHaveLength(1);
    await releaseSchedulerLease(winners[0]!);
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
    expect(newOwner).not.toBe(originalOwner);

    await releaseSchedulerLease(originalOwner!);
    await expect(tryAcquireSchedulerLease()).resolves.toBeNull();

    await releaseSchedulerLease(newOwner!);
    await expect(tryAcquireSchedulerLease()).resolves.toBeTruthy();
  });

  it("renews only with the current owner token", async () => {
    const owner = await tryAcquireSchedulerLease();
    expect(owner).toBeTruthy();
    const before = await prisma.schedulerLease.findUniqueOrThrow({
      where: { id: LEASE_ID },
      select: { expiresAt: true },
    });

    await expect(renewSchedulerLease("wrong-owner")).resolves.toBe(false);
    await expect(renewSchedulerLease(owner!)).resolves.toBe(true);
    const after = await prisma.schedulerLease.findUniqueOrThrow({
      where: { id: LEASE_ID },
      select: { expiresAt: true },
    });
    expect(after.expiresAt.getTime()).toBeGreaterThan(
      before.expiresAt.getTime(),
    );

    await releaseSchedulerLease(owner!);
    await expect(renewSchedulerLease(owner!)).resolves.toBe(false);
  });
});
