import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const sendAssessmentMock = vi.hoisted(() =>
  vi.fn().mockRejectedValue(new Error("forced send failure")),
);

vi.mock("@/lib/db/assessments", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/assessments")>();
  return {
    ...actual,
    sendAssessment: sendAssessmentMock,
  };
});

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
  it("deletes the draft clone and restores the original schedule", async () => {
    const template = await prisma.template.create({
      data: {
        name: `${PREFIX} Template`,
        description: "",
        status: "PUBLISHED",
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

    const count = await runRecurringAssessments({
      now: new Date("2026-01-31T12:00:00.000Z"),
      defaultDueInDays: 21,
      appUrl: "http://localhost:3000",
      smtpConfigured: false,
    });

    expect(count).toBe(0);
    expect(sendAssessmentMock).toHaveBeenCalledTimes(1);
    const assessments = await prisma.assessment.findMany({
      where: { vendorId: vendor.id },
    });
    expect(assessments).toHaveLength(1);
    expect(assessments[0]?.id).toBe(original.id);
    expect(assessments[0]?.nextRunAt).toEqual(previousNextRunAt);
  });
});
