import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import {
  getAssessmentOperationsReportData,
  getObligationsReportData,
} from "@/lib/db/reports";

const VENDOR_PREFIX = "P90 Reports Vendor";
const DAY_MS = 24 * 60 * 60 * 1000;

async function cleanup() {
  await prisma.vendor.deleteMany({
    where: { name: { startsWith: VENDOR_PREFIX } },
  });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("report data queries (integration)", () => {
  it("returns obligations and gates reassessments", async () => {
    const now = new Date();
    const vendor = await prisma.vendor.create({
      data: {
        name: `${VENDOR_PREFIX} ${Date.now()}`,
        contactEmail: "reports@example.test",
        contractRenewalDate: new Date(now.getTime() + 5 * DAY_MS),
      },
      select: { id: true, name: true },
    });
    await prisma.vendorCertification.create({
      data: {
        vendorId: vendor.id,
        name: "SOC 2 Type II",
        expiresDate: new Date(now.getTime() + 3 * DAY_MS),
      },
    });
    await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "Reports Recurring Assessment",
        status: "SENT",
        recurrence: "QUARTERLY",
        nextRunAt: new Date(now.getTime() + 7 * DAY_MS),
      },
    });

    const restricted = await getObligationsReportData({
      includeReassessments: false,
    });
    expect(
      restricted.certifications.some((item) => item.vendorName === vendor.name),
    ).toBe(true);
    expect(
      restricted.contracts.some((item) => item.vendorName === vendor.name),
    ).toBe(true);
    expect(restricted.reassessments).toEqual([]);

    const full = await getObligationsReportData({
      includeReassessments: true,
    });
    expect(
      full.reassessments.some((item) => item.vendorName === vendor.name),
    ).toBe(true);
  });

  it("returns assessment operation rows and status counts", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${VENDOR_PREFIX} Ops ${Date.now()}`,
        contactEmail: "ops@example.test",
      },
      select: { id: true, name: true },
    });
    await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "Reports Ops Assessment",
        status: "SENT",
      },
    });

    const data = await getAssessmentOperationsReportData();
    const row = data.assessments.find(
      (assessment) =>
        assessment.title === "Reports Ops Assessment" &&
        assessment.vendorName === vendor.name,
    );
    expect(row?.status).toBe("SENT");
    expect(data.statusCounts.SENT).toBeGreaterThanOrEqual(1);
    expect(data.totalAssessments).toBeGreaterThanOrEqual(1);
  });
});
