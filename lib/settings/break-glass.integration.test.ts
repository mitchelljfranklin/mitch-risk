import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  generateBreakGlassToken,
  hashBreakGlassToken,
} from "@/lib/break-glass";
import { prisma } from "@/lib/prisma";
import {
  consumeBreakGlassToken,
  getBreakGlassHash,
  setBreakGlassHash,
} from "@/lib/settings";

const BREAK_GLASS_KEY = "sso.breakGlassHash";

type SettingSnapshot = {
  category: string;
  key: string;
  value: unknown;
  isSecret: boolean;
} | null;

let snapshot: SettingSnapshot = null;

beforeAll(async () => {
  const row = await prisma.appSetting.findUnique({
    where: { key: BREAK_GLASS_KEY },
  });
  snapshot = row
    ? {
        category: row.category,
        key: row.key,
        value: row.value,
        isSecret: row.isSecret,
      }
    : null;
});

afterAll(async () => {
  if (snapshot) {
    await prisma.appSetting.upsert({
      where: { key: BREAK_GLASS_KEY },
      update: {
        category: snapshot.category,
        value: snapshot.value as never,
        isSecret: snapshot.isSecret,
      },
      create: {
        category: snapshot.category,
        key: snapshot.key,
        value: snapshot.value as never,
        isSecret: snapshot.isSecret,
      },
    });
  } else {
    await prisma.appSetting.deleteMany({ where: { key: BREAK_GLASS_KEY } });
  }
  await prisma.$disconnect();
});

describe("break-glass token consumption (integration)", () => {
  it("accepts the matching token once and rejects wrong or replayed tokens", async () => {
    const token = generateBreakGlassToken();
    const hash = await hashBreakGlassToken(token);
    await setBreakGlassHash(hash);

    expect(await getBreakGlassHash()).toBe(hash);
    expect(await consumeBreakGlassToken("wrong-token")).toBe(false);
    expect(await getBreakGlassHash()).toBe(hash);
    expect(await consumeBreakGlassToken(token)).toBe(true);
    expect(await consumeBreakGlassToken(token)).toBe(false);
    expect(await getBreakGlassHash()).toBeNull();
  });
});
