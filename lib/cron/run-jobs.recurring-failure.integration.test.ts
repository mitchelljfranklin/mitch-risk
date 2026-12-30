import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runRecurringAssessments } from "@/lib/cron/run-jobs";
import { prisma } from "@/lib/prisma";

const PREFIX = `Recurring Failure ${randomUUID()}`;

async function cleanup() {
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.template.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("recurring assessment failure recovery", () => {
  it("rolls back clone creation and leaves the original schedule intact on failure", async () => {
    const template = await prisma.template.create({
      data: {
        name: `${PREFIX} Template`,
        description: "",
        status: "DRAFT",
      },
      select: { id: true },
    });
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Vendor`,
        contactEmail: "recurring-failure@example.test",
      },
    });
    const previousNextRunAt = new Date("2026-01-25T00:00:00.000Z");
    const original = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        templateId: template.id,
        title: `${PREFIX} Assessment`,
        status: "SENT",
        recurrence: "ANNUAL",
        nextRunAt: previousNextRunAt,
      },
    });

    const failures: string[] = [];
    const count = await runRecurringAssessments({
      now: new Date("2026-01-31T12:00:00.000Z"),
      defaultDueInDays: 21,
      appUrl: "http://localhost:3000",
      smtpConfigured: false,
      onFailure: (message) => failures.push(message),
    });

    expect(count).toBe(0);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(`creation failed for ${original.id}`);
    const assessments = await prisma.assessment.findMany({
      where: { vendorId: vendor.id },
    });
    expect(assessments).toHaveLength(1);
    expect(assessments[0]?.id).toBe(original.id);
    expect(assessments[0]?.nextRunAt).toEqual(previousNextRunAt);
  });
});
