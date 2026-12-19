import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { buildPortfolioPdfData } from "@/lib/portfolio-report";

function dashboardFixture() {
  return {
    vendorCount: 2,
    averageScore: 0.72,
    needsAttention: 8,
    attentionBreakdown: {
      unreviewed: 2,
      overdueAssessments: 1,
      belowThreshold: 2,
      reassessments: 1,
      clarifications: 1,
      failedEmails: 1,
    },
    scoreDistribution: { green: 1, amber: 1, red: 0, unscored: 0 },
    assessmentStatusCounts: {
      COMPLETED: 3,
      SENT: 1,
      SUBMITTED: 2,
      OVERDUE: 1,
    },
    riskByTier: [
      { tier: "HIGH", green: 1, amber: 1, red: 0, unscored: 0 },
      { tier: "Unspecified", green: 0, amber: 0, red: 0, unscored: 1 },
    ],
    vendors: [
      {
        id: "vendor-1",
        name: "Vendor With Assessments",
        tier: "HIGH",
        overallScore: 0.9,
        lastAssessedAt: new Date("2026-08-02T00:00:00Z"),
        assessmentCount: 5,
        overdueCount: 0,
      },
      {
        id: "vendor-2",
        name: "Never Assessed Vendor",
        tier: null,
        overallScore: null,
        lastAssessedAt: null,
        assessmentCount: 0,
        overdueCount: 2,
      },
    ],
    attentionGroups: {
      overdue: [
        {
          vendorName: "Newer Overdue",
          overdueCount: 1,
          mostOverdueDate: new Date("2026-08-10T00:00:00Z"),
        },
        {
          vendorName: "Older Overdue",
          overdueCount: 2,
          mostOverdueDate: new Date("2026-06-01T00:00:00Z"),
        },
      ],
      belowThreshold: [
        { vendorName: "Higher Score", score: 0.55 },
        { vendorName: "Lower Score", score: 0.4 },
      ],
    },
    topDeficientControls: [
      {
        code: "A.5.19",
        title: "Information security in supplier relationships",
        vendorCount: 2,
        frameworkName: "ISO 27001",
        frameworkVersion: "2022",
        domain: "Supplier relationships",
      },
    ],
  };
}

function optionsFixture() {
  return {
    findings: {
      open: 4,
      remediated: 2,
      riskAccepted: 1,
      openBySeverity: { CRITICAL: 1, HIGH: 1, MEDIUM: 2, LOW: 0 },
    },
    coverage: {
      totalVendors: 2,
      assessedInLast12Months: 1,
      notAssessedInLast12Months: 0,
      neverAssessed: 1,
      mappedToFramework: 1,
    },
    openFindingsByVendor: {
      "vendor-1": { openCount: 3 },
    },
    obligations: [
      {
        id: "cert-1",
        type: "Certification" as const,
        label: "SOC 2 Type II",
        vendorName: "Vendor With Assessments",
        date: new Date("2026-09-01T00:00:00Z"),
        daysUntil: 6,
      },
    ],
    reassessments: [
      {
        id: "assessment-1",
        label: "Annual security review",
        vendorName: "Vendor With Assessments",
        date: new Date("2026-09-10T00:00:00Z"),
        daysUntil: 15,
      },
    ],
  };
}

const DEFAULT_THRESHOLDS = { green: 0.85, amber: 0.6 };

describe("buildPortfolioPdfData", () => {
  it("maps per-vendor assessment counts and last assessed dates", () => {
    const data = buildPortfolioPdfData(
      dashboardFixture(),
      "Acme",
      "2026-08-26",
      DEFAULT_THRESHOLDS,
      optionsFixture(),
    );

    expect(data.organizationName).toBe("Acme");
    expect(data.generatedDate).toBe("2026-08-26");
    expect(data.vendorCount).toBe(2);

    const counted = data.vendors.find(
      (vendor) => vendor.name === "Vendor With Assessments",
    );
    expect(counted?.assessmentCount).toBe(5);
    expect(counted?.lastAssessedAt).toEqual(new Date("2026-08-02T00:00:00Z"));
    expect(counted?.openFindings).toBe(3);

    const unassessed = data.vendors.find(
      (vendor) => vendor.name === "Never Assessed Vendor",
    );
    expect(unassessed?.assessmentCount).toBe(0);
    expect(unassessed?.lastAssessedAt).toBeNull();
    expect(unassessed?.openFindings).toBe(0);
    expect(unassessed?.overdueCount).toBe(2);
  });

  it("maps top deficient controls with framework, domain and affected counts", () => {
    const data = buildPortfolioPdfData(
      dashboardFixture(),
      "Acme",
      "2026-08-26",
      DEFAULT_THRESHOLDS,
      optionsFixture(),
    );

    expect(data.topControls).toEqual([
      {
        code: "A.5.19",
        title: "Information security in supplier relationships",
        vendorCount: 2,
        frameworkName: "ISO 27001",
        frameworkVersion: "2022",
        domain: "Supplier relationships",
      },
    ]);
  });

  it("carries configured RAG thresholds into PDF data", () => {
    const data = buildPortfolioPdfData(
      dashboardFixture(),
      "Acme",
      "2026-08-26",
      { green: 0.9, amber: 0.7 },
      optionsFixture(),
    );

    expect(data.ragThresholds).toEqual({
      green: 0.9,
      amber: 0.7,
      greenPercent: 90,
      amberPercent: 70,
    });
  });

  it("keeps exact thresholds for score banding while rounding display percentages", () => {
    const data = buildPortfolioPdfData(
      dashboardFixture(),
      "Acme",
      "2026-08-26",
      { green: 0.855, amber: 0.605 },
      optionsFixture(),
    );

    expect(data.ragThresholds).toEqual({
      green: 0.855,
      amber: 0.605,
      greenPercent: 86,
      amberPercent: 61,
    });
  });

  it("keeps overdue counts out of the total assessments and totals risk by tier", () => {
    const data = buildPortfolioPdfData(
      dashboardFixture(),
      "Acme",
      "2026-08-26",
      DEFAULT_THRESHOLDS,
      optionsFixture(),
    );

    expect(data.totalAssessments).toBe(6);
    expect(data.overdueAssessments).toBe(1);
    expect(data.submittedAwaitingReview).toBe(2);
    expect(data.riskByTier).toEqual([
      {
        tier: "HIGH",
        green: 1,
        amber: 1,
        red: 0,
        unscored: 0,
        total: 2,
      },
      {
        tier: "Unspecified",
        green: 0,
        amber: 0,
        red: 0,
        unscored: 1,
        total: 1,
      },
    ]);
  });

  it("keeps the needs-attention total aligned with its six-category breakdown", () => {
    const data = buildPortfolioPdfData(
      dashboardFixture(),
      "Acme",
      "2026-08-26",
      DEFAULT_THRESHOLDS,
      optionsFixture(),
    );
    const breakdownTotal = Object.values(data.needsAttentionBreakdown).reduce(
      (sum, value) => sum + value,
      0,
    );
    expect(data.needsAttention).toBe(breakdownTotal);
    expect(data.needsAttentionBreakdown.failedEmails).toBe(1);
    expect(data.showFailedEmails).toBe(true);
  });

  it("hides the failed-email row and excludes it from the attention total when not permitted", () => {
    const data = buildPortfolioPdfData(
      dashboardFixture(),
      "Acme",
      "2026-08-26",
      DEFAULT_THRESHOLDS,
      { ...optionsFixture(), includeFailedEmails: false },
    );
    expect(data.showFailedEmails).toBe(false);
    expect(data.needsAttentionBreakdown.failedEmails).toBe(0);
    expect(data.needsAttention).toBe(7);
  });

  it("documents the current scoring, attention and legacy reassessment model", () => {
    const messages = JSON.parse(
      fs.readFileSync("messages/en.json", "utf8"),
    ) as {
      Pdf: {
        portfolio: { noteScoring: string; noteAttention: string };
        obligationsReport: { noteReassessments: string };
      };
    };
    expect(messages.Pdf.portfolio.noteScoring).toContain(
      "latest scored assessment",
    );
    expect(messages.Pdf.portfolio.noteAttention).toContain("failed emails");
    expect(messages.Pdf.portfolio.noteAttention).toContain(
      "stored next-review date",
    );
    expect(messages.Pdf.portfolio.noteAttention).toContain("reassessments");
    expect(messages.Pdf.obligationsReport.noteReassessments).toContain(
      "legacy schedules",
    );
  });

  it("orders attention entries for triage", () => {
    const data = buildPortfolioPdfData(
      dashboardFixture(),
      "Acme",
      "2026-08-26",
      DEFAULT_THRESHOLDS,
      optionsFixture(),
    );

    expect(
      data.needsAttentionDetails.overdue.map((entry) => entry.vendorName),
    ).toEqual(["Older Overdue", "Newer Overdue"]);
    expect(
      data.needsAttentionDetails.belowThreshold.map(
        (entry) => entry.vendorName,
      ),
    ).toEqual(["Lower Score", "Higher Score"]);
  });

  it("maps findings, coverage, obligations and reassessments", () => {
    const data = buildPortfolioPdfData(
      dashboardFixture(),
      "Acme",
      "2026-08-26",
      DEFAULT_THRESHOLDS,
      optionsFixture(),
    );

    expect(data.findings).toEqual({
      open: 4,
      remediated: 2,
      riskAccepted: 1,
      openBySeverity: { CRITICAL: 1, HIGH: 1, MEDIUM: 2, LOW: 0 },
    });
    expect(data.coverage.mappedToFramework).toBe(1);
    expect(data.obligations).toHaveLength(1);
    expect(data.reassessments).toEqual([
      {
        id: "assessment-1",
        label: "Annual security review",
        vendorName: "Vendor With Assessments",
        date: new Date("2026-09-10T00:00:00Z"),
        daysUntil: 15,
      },
    ]);
  });
});
