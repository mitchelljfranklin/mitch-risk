import { afterAll, describe, expect, it } from "vitest";

import { getDashboardData } from "@/lib/db/compliance";
import { prisma } from "@/lib/prisma";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("getDashboardData vendor-only scope (integration)", () => {
  it("zeroes assessment and finding metrics without assessments:view", async () => {
    const dashboard = await getDashboardData({
      includeAssessmentData: false,
      includeFailedEmails: false,
    });

    expect(dashboard.openFindings).toBe(0);
    expect(dashboard.topDeficientControls).toEqual([]);
    expect(dashboard.portfolioScoreTrend).toEqual([]);
    expect(dashboard.scoreTrend).toBe("stable");
    expect(dashboard.findingTrend).toBe("stable");
    expect(dashboard.assessmentStatusCounts).toEqual({
      DRAFT: 0,
      SENT: 0,
      IN_PROGRESS: 0,
      SUBMITTED: 0,
      UNDER_REVIEW: 0,
      COMPLETED: 0,
      OVERDUE: 0,
    });
    expect(dashboard.attentionBreakdown).toMatchObject({
      unreviewed: 0,
      overdueAssessments: 0,
      reassessments: 0,
      clarifications: 0,
      failedEmails: 0,
    });
    expect(dashboard.attentionGroups.overdue).toEqual([]);
    expect(dashboard.attentionGroups.unreviewed).toEqual([]);
    expect(dashboard.attentionGroups.clarifications).toEqual([]);
    expect(
      dashboard.vendors.every(
        (vendor) =>
          vendor.assessmentCount === 0 &&
          vendor.overdueCount === 0 &&
          vendor.latestAssessmentTitle === null &&
          vendor.latestAssessmentDate === null,
      ),
    ).toBe(true);
  });

  it("keeps vendor-level score metrics available with vendors:view", async () => {
    const assessedAt = new Date("2026-01-15T00:00:00.000Z");
    const vendor = await prisma.vendor.create({
      data: {
        name: `Vendor-only dashboard ${Date.now()}`,
        contactEmail: "vendor-only-dashboard@example.test",
        tier: "HIGH",
        overallScore: 0.2,
        lastAssessedAt: assessedAt,
      },
      select: { id: true, name: true },
    });

    try {
      const dashboard = await getDashboardData({
        includeAssessmentData: false,
        includeFailedEmails: false,
      });
      const row = dashboard.vendors.find((entry) => entry.id === vendor.id);
      expect(row).toMatchObject({
        id: vendor.id,
        name: vendor.name,
        tier: "HIGH",
        overallScore: 0.2,
        lastAssessedAt: assessedAt,
        assessmentCount: 0,
        overdueCount: 0,
        latestAssessmentTitle: null,
        latestAssessmentDate: null,
      });
      expect(dashboard.averageScore).not.toBeNull();
      expect(
        dashboard.scoreDistribution.green +
          dashboard.scoreDistribution.amber +
          dashboard.scoreDistribution.red +
          dashboard.scoreDistribution.unscored,
      ).toBe(dashboard.vendorCount);
      const highTier = dashboard.riskByTier.find(
        (entry) => entry.tier === "HIGH",
      );
      expect(highTier?.total ?? 0).toBeGreaterThan(0);
    } finally {
      await prisma.vendor.delete({ where: { id: vendor.id } });
    }
  });
});
