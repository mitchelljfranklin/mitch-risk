import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { runRecurringAssessments } from "@/lib/cron/run-jobs";
import { createAssessment, sendAssessment } from "@/lib/db/assessments";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";

const PREFIX = `Recurring Job ${randomUUID()}`;

function buildQuestion(): QuestionInput {
  return {
    text: "Do you enforce MFA?",
    type: "YES_NO",
    helpText: "",
    riskWeight: "HIGH",
    required: true,
    options: [],
    expectedAnswer: "YES",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
  };
}

async function cleanup() {
  const vendors = await prisma.vendor.findMany({
    where: { name: { startsWith: PREFIX } },
    select: { id: true },
  });
  for (const vendor of vendors) {
    await deleteVendor(vendor.id);
  }
  await prisma.template.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(cleanup);
beforeEach(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

async function createDueRecurringFixture(portalPassword?: string) {
  const template = await createTemplate({
    name: `${PREFIX} Template ${randomUUID()}`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  await addQuestion(section.id, buildQuestion());
  await publishTemplate(template.id);

  const vendor = await createVendor({
    name: `${PREFIX} Vendor ${randomUUID()}`,
    contactName: "",
    contactEmail: "recurring@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const original = await createAssessment(vendor.id, {
    title: `${PREFIX} Assessment`,
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  await sendAssessment(original.id, portalPassword);
  await prisma.assessment.update({
    where: { id: original.id },
    data: {
      recurrence: "QUARTERLY",
      nextRunAt: new Date("2026-01-25T00:00:00.000Z"),
    },
  });
  return { template, vendor, original };
}

describe("recurring assessment job", () => {
  it("creates one due-dated assessment, clamps the next run, and is idempotent", async () => {
    const { template, vendor, original } = await createDueRecurringFixture();
    const now = new Date("2026-01-31T12:00:00.000Z");

    const firstCount = await runRecurringAssessments({
      now,
      defaultDueInDays: 21,
      appUrl: "http://localhost:3000",
      smtpConfigured: false,
    });
    expect(firstCount).toBe(1);

    const assessments = await prisma.assessment.findMany({
      where: { vendorId: vendor.id },
      orderBy: { createdAt: "asc" },
    });
    expect(assessments).toHaveLength(2);
    const updatedOriginal = assessments.find(
      (assessment) => assessment.id === original.id,
    );
    const clone = assessments.find(
      (assessment) => assessment.id !== original.id,
    );
    expect(updatedOriginal?.nextRunAt).toBeNull();
    expect(clone).toMatchObject({
      status: "SENT",
      recurrence: "QUARTERLY",
      templateId: template.id,
      title: `${PREFIX} Assessment`,
    });
    expect(clone?.dueDate).toEqual(new Date("2026-02-21T00:00:00.000Z"));
    expect(clone?.nextRunAt).toEqual(new Date("2026-04-30T00:00:00.000Z"));

    const secondCount = await runRecurringAssessments({
      now,
      defaultDueInDays: 21,
      appUrl: "http://localhost:3000",
      smtpConfigured: false,
    });
    expect(secondCount).toBe(0);
    expect(
      await prisma.assessment.count({ where: { vendorId: vendor.id } }),
    ).toBe(2);
  });

  it("creates only one clone when two runs race", async () => {
    const { vendor } = await createDueRecurringFixture();
    const now = new Date("2026-01-31T12:00:00.000Z");

    const counts = await Promise.all([
      runRecurringAssessments({
        now,
        defaultDueInDays: 21,
        appUrl: "http://localhost:3000",
        smtpConfigured: false,
      }),
      runRecurringAssessments({
        now,
        defaultDueInDays: 21,
        appUrl: "http://localhost:3000",
        smtpConfigured: false,
      }),
    ]);

    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(1);
    expect(
      await prisma.assessment.count({ where: { vendorId: vendor.id } }),
    ).toBe(2);
  });

  it("reports invite email failures without aborting recurring creation", async () => {
    const { vendor, original } = await createDueRecurringFixture();
    const now = new Date("2026-01-31T12:00:00.000Z");
    const failures: string[] = [];
    let cloneId: string | null = null;
    try {
      const count = await runRecurringAssessments({
        now,
        defaultDueInDays: 21,
        appUrl: "http://localhost:3000",
        smtpConfigured: true,
        onFailure: (message) => failures.push(message),
      });
      expect(count).toBe(1);
      expect(failures).toHaveLength(1);
      expect(failures[0]).toContain("invite email failed for assessment");
      const clone = await prisma.assessment.findFirstOrThrow({
        where: { vendorId: vendor.id, id: { not: original.id } },
        select: { id: true },
      });
      cloneId = clone.id;
    } finally {
      if (cloneId) {
        await prisma.notificationLog.deleteMany({
          where: { assessmentId: cloneId },
        });
      }
      await cleanup();
    }
  });

  it("preserves portal password protection on the recurring clone", async () => {
    const { vendor, original } = await createDueRecurringFixture(
      "recurring-password-12345",
    );
    const now = new Date("2026-01-31T12:00:00.000Z");

    await runRecurringAssessments({
      now,
      defaultDueInDays: 21,
      appUrl: "http://localhost:3000",
      smtpConfigured: false,
    });

    const source = await prisma.assessment.findUniqueOrThrow({
      where: { id: original.id },
      select: { portalPasswordHash: true },
    });
    const clone = await prisma.assessment.findFirstOrThrow({
      where: { vendorId: vendor.id, id: { not: original.id } },
      select: { portalPasswordHash: true, status: true },
    });
    expect(source.portalPasswordHash).toBeTruthy();
    expect(clone.status).toBe("SENT");
    expect(clone.portalPasswordHash).toBe(source.portalPasswordHash);
  });
});
