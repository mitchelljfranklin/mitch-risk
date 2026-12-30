import { prisma } from "@/lib/prisma";

export async function claimExpiredSchedulerLeaseRecord(params: {
  id: string;
  ownerToken: string;
  now: Date;
  expiresAt: Date;
}): Promise<boolean> {
  const claimed = await prisma.schedulerLease.updateMany({
    where: {
      id: params.id,
      expiresAt: { lte: params.now },
    },
    data: { ownerToken: params.ownerToken, expiresAt: params.expiresAt },
  });
  return claimed.count > 0;
}

export function createSchedulerLeaseRecord(params: {
  id: string;
  ownerToken: string;
  expiresAt: Date;
}) {
  return prisma.schedulerLease.create({
    data: {
      id: params.id,
      ownerToken: params.ownerToken,
      expiresAt: params.expiresAt,
    },
  });
}

export async function renewSchedulerLeaseRecord(params: {
  id: string;
  ownerToken: string;
  expiresAt: Date;
}): Promise<boolean> {
  const renewed = await prisma.schedulerLease.updateMany({
    where: { id: params.id, ownerToken: params.ownerToken },
    data: { expiresAt: params.expiresAt },
  });
  return renewed.count > 0;
}

export async function releaseSchedulerLeaseRecord(params: {
  id: string;
  ownerToken: string;
}): Promise<void> {
  await prisma.schedulerLease.updateMany({
    where: { id: params.id, ownerToken: params.ownerToken },
    data: { ownerToken: "", expiresAt: new Date(0) },
  });
}
