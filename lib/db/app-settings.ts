import { type Prisma } from "../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  scoringSettingsSchema,
  type ScoringSettings,
} from "@/lib/settings/schema";

export type AppSettingEntry = {
  key: string;
  category: string;
  value: Prisma.InputJsonValue;
  isSecret?: boolean;
};

export type AppSettingValueRow = {
  key: string;
  value: Prisma.JsonValue;
};

export function getAppSettingRow(key: string) {
  return prisma.appSetting.findUnique({ where: { key } });
}

export function getAppSettingValue(key: string) {
  return prisma.appSetting.findUnique({
    where: { key },
    select: { value: true },
  });
}

export function getAppSettingRowsByKeys(
  keys: string[],
): Promise<AppSettingValueRow[]> {
  if (keys.length === 0) return Promise.resolve([]);
  return prisma.appSetting.findMany({
    where: { key: { in: keys } },
    select: { key: true, value: true },
  });
}

export function readCategoryRows(
  category: string,
  client: typeof prisma | Prisma.TransactionClient = prisma,
): Promise<AppSettingValueRow[]> {
  return client.appSetting.findMany({
    where: { category },
    select: { key: true, value: true },
  });
}

export async function upsertAppSetting(entry: AppSettingEntry): Promise<void> {
  await prisma.appSetting.upsert({
    where: { key: entry.key },
    update: {
      value: entry.value,
      category: entry.category,
      isSecret: entry.isSecret ?? false,
    },
    create: {
      key: entry.key,
      category: entry.category,
      value: entry.value,
      isSecret: entry.isSecret ?? false,
    },
  });
}

export async function persistAppSettingEntries(
  entries: AppSettingEntry[],
): Promise<void> {
  if (entries.length === 0) return;
  const operations = entries.map((entry) =>
    prisma.appSetting.upsert({
      where: { key: entry.key },
      update: {
        value: entry.value,
        category: entry.category,
        isSecret: entry.isSecret ?? false,
      },
      create: {
        key: entry.key,
        category: entry.category,
        value: entry.value,
        isSecret: entry.isSecret ?? false,
      },
    }),
  );
  await prisma.$transaction(operations);
}

export async function claimBreakGlassConsumption(params: {
  hash: string;
  expiresAt: string;
  value: Record<string, unknown>;
}): Promise<boolean> {
  const claimed = await prisma.appSetting.updateMany({
    where: {
      key: "sso.breakGlassHash",
      AND: [
        { value: { path: ["consumed"], equals: false } },
        { value: { path: ["hash"], equals: params.hash } },
        { value: { path: ["expiresAt"], equals: params.expiresAt } },
      ],
    },
    data: {
      value: { ...params.value, consumed: true } as Prisma.InputJsonValue,
    },
  });
  return claimed.count > 0;
}

function scoringCategoryRecord(
  rows: { key: string; value: Prisma.JsonValue }[],
): Record<string, unknown> {
  const record: Record<string, unknown> = {};
  for (const row of rows) {
    const field = row.key.startsWith("scoring.")
      ? row.key.slice("scoring.".length)
      : row.key;
    record[field] = row.value;
  }
  return record;
}

function sameRiskWeights(
  first: ScoringSettings["riskWeights"],
  second: ScoringSettings["riskWeights"],
): boolean {
  return (
    first.CRITICAL === second.CRITICAL &&
    first.HIGH === second.HIGH &&
    first.MEDIUM === second.MEDIUM &&
    first.LOW === second.LOW
  );
}

async function upsertScoringSetting(
  tx: Prisma.TransactionClient,
  field: string,
  value: Prisma.InputJsonValue,
): Promise<void> {
  const key = `scoring.${field}`;
  await tx.appSetting.upsert({
    where: { key },
    update: { value, category: "scoring", isSecret: false },
    create: { key, category: "scoring", value, isSecret: false },
  });
}

export async function updateScoringSettingsWithRescoreState(
  input: ScoringSettings,
): Promise<{ before: ScoringSettings; needsRescore: boolean }> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1919246444, 1)::text`;
    const rows = await tx.appSetting.findMany({
      where: { category: "scoring" },
      select: { key: true, value: true },
    });
    const record = scoringCategoryRecord(rows);
    const before = scoringSettingsSchema.parse(record);
    const weightsChanged = !sameRiskWeights(
      before.riskWeights,
      input.riskWeights,
    );
    const rescorePending = record.rescorePending === true;
    const needsRescore = weightsChanged || rescorePending;
    await upsertScoringSetting(
      tx,
      "riskWeights",
      input.riskWeights as unknown as Prisma.InputJsonValue,
    );
    await upsertScoringSetting(
      tx,
      "ragThresholds",
      input.ragThresholds as unknown as Prisma.InputJsonValue,
    );
    if (needsRescore) {
      await upsertScoringSetting(tx, "rescorePending", true);
    }
    return { before, needsRescore };
  });
}

export async function completeScoringRescore(
  expectedWeights: ScoringSettings["riskWeights"],
  succeeded: boolean,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1919246444, 1)::text`;
    const rows = await tx.appSetting.findMany({
      where: { category: "scoring" },
      select: { key: true, value: true },
    });
    const record = scoringCategoryRecord(rows);
    const current = scoringSettingsSchema.parse(record);
    const nextPending =
      !succeeded || !sameRiskWeights(current.riskWeights, expectedWeights);
    if ((record.rescorePending === true) === nextPending) return;
    await upsertScoringSetting(tx, "rescorePending", nextPending);
  });
}
