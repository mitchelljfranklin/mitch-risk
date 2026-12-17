import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  type AssessmentStatus,
  type FindingStatus,
  type Recurrence,
  type RiskWeight,
} from "../../prisma/generated/prisma/client";

import {
  computeAverageLatestCompletedScorePercent,
  computeLatestCompletedScoreTrend,
  computeQuarterAverageDeltaPoints,
  lastTwelveUtcMonthStarts,
  type CompletedScoreSample,
} from "@/lib/dashboard-overview";
import {
  getDashboardOverviewData,
  getDashboardVendorSummary,
  getPortfolioCoverage,
  listRecentAssessmentActivityDates,
} from "@/lib/db/dashboard-overview";
import { getVendorListStats } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { getScoringSettings } from "@/lib/settings";

const VENDOR_A = "P-Dash Vendor A";
const VENDOR_B = "P-Dash Vendor B";
const VENDOR_C = "P-Dash Vendor C";
const VENDOR_D = "P-Dash Vendor D";
const VENDOR_RECENT_CUTOFF = "P-Dash Recent Cutoff Vendor";
const VENDOR_STALE_CUTOFF = "P-Dash Stale Cutoff Vendor";
const VENDOR_BOUNDARY = "P-Dash Boundary Vendor";
const VENDOR_BULK = "P-Dash Bulk Vendor";
const VENDOR_LEAP = "P-Dash Leap Vendor";
const TEMPLATE_NAME = "P-Dash Template";
const NOW = new Date("2030-06-15T12:00:00.000Z");
const VENDOR_NAMES = [
  VENDOR_A,
  VENDOR_B,
  VENDOR_C,
  VENDOR_D,
  VENDOR_RECENT_CUTOFF,
  VENDOR_STALE_CUTOFF,
  VENDOR_BOUNDARY,
  VENDOR_BULK,
  VENDOR_LEAP,
];

type VendorFixture = {
  id: string;
};

type AssessmentFixture = {
  id: string;
};

type AssessmentFixtureInput = {
  vendorId: string;
  title: string;
  status: AssessmentStatus;
  createdAt: Date;
  updatedAt: Date;
  dueDate?: Date | null;
  sentAt?: Date | null;
  submittedAt?: Date | null;
  completedAt?: Date | null;
  score?: number | null;
  recurrence?: Recurrence;
  nextRunAt?: Date | null;
  controlIds?: string[][];
};

type FindingFixtureInput = {
  assessmentId: string;
  severity: RiskWeight;
  status: FindingStatus;
  createdAt: Date;
  resolvedAt?: Date | null;
};

async function cleanup() {
  await prisma.vendor.deleteMany({
    where: { name: { in: VENDOR_NAMES } },
  });
  await prisma.template.deleteMany({ where: { name: TEMPLATE_NAME } });
}

async function createVendorFixture(
  name: string,
  createdAt: Date,
  lastAssessedAt: Date | null,
): Promise<VendorFixture> {
  return prisma.vendor.create({
    data: {
      name,
      contactEmail: `${name.replaceAll(" ", ".").toLowerCase()}@example.test`,
      createdAt,
      updatedAt: createdAt,
      lastAssessedAt,
    },
    select: { id: true },
  });
}

async function createAssessmentFixture(
  templateId: string,
  input: AssessmentFixtureInput,
): Promise<AssessmentFixture> {
  const assessment = await prisma.assessment.create({
    data: {
      vendorId: input.vendorId,
      templateId,
      title: input.title,
      status: input.status,
      dueDate: input.dueDate ?? null,
      sentAt: input.sentAt ?? null,
      submittedAt: input.submittedAt ?? null,
      completedAt: input.completedAt ?? null,
      score: input.score ?? null,
      recurrence: input.recurrence ?? "NONE",
      nextRunAt: input.nextRunAt ?? null,
      createdAt: input.createdAt,
      updatedAt: input.updatedAt,
    },
    select: { id: true },
  });

  const controlIdsByQuestion = input.controlIds ?? [];
  for (const [questionIndex, controlIds] of controlIdsByQuestion.entries()) {
    await prisma.assessmentQuestion.create({
      data: {
        assessmentId: assessment.id,
        sectionTitle: "Core",
        text: `Question ${questionIndex + 1}`,
        type: "YES_NO",
        riskWeight: "MEDIUM",
        required: false,
        order: questionIndex,
        controlIds,
      },
    });
  }

  return assessment;
}

async function createFindingFixture(input: FindingFixtureInput) {
  await prisma.finding.create({
    data: {
      assessmentId: input.assessmentId,
      severity: input.severity,
      status: input.status,
      title: `Fixture ${input.severity} finding`,
      description: "Fixture finding",
      createdAt: input.createdAt,
      resolvedAt: input.resolvedAt ?? null,
    },
  });
}

describe("getDashboardOverviewData (integration)", () => {
  let baseline: Awaited<ReturnType<typeof getDashboardOverviewData>>;
  let result: Awaited<ReturnType<typeof getDashboardOverviewData>>;
  let baselineCompletedSamples: CompletedScoreSample[];
  let templateId: string;
  let vendorA: VendorFixture;
  let vendorB: VendorFixture;
  let vendorD: VendorFixture;
  let assessmentA1: AssessmentFixture;
  let assessmentA2: AssessmentFixture;
  let assessmentB1: AssessmentFixture;
  let assessmentB2: AssessmentFixture;
  let assessmentA3: AssessmentFixture;
  let assessmentA4: AssessmentFixture;
  let assessmentB3: AssessmentFixture;
  let assessmentB4: AssessmentFixture;

  beforeAll(async () => {
    await cleanup();
    const baselineCompletedAssessments = await prisma.assessment.findMany({
      where: {
        status: { in: ["SUBMITTED", "UNDER_REVIEW", "COMPLETED"] },
        score: { not: null },
      },
      select: {
        id: true,
        vendorId: true,
        score: true,
        completedAt: true,
        submittedAt: true,
        createdAt: true,
      },
    });
    baselineCompletedSamples = baselineCompletedAssessments.flatMap(
      (assessment) => {
        if (assessment.score === null) {
          return [];
        }
        return [
          {
            assessmentId: assessment.id,
            vendorId: assessment.vendorId,
            score: assessment.score,
            completedAt:
              assessment.submittedAt ??
              assessment.completedAt ??
              assessment.createdAt,
          },
        ];
      },
    );
    baseline = await getDashboardOverviewData({ now: NOW });

    const template = await prisma.template.create({
      data: {
        name: TEMPLATE_NAME,
        version: 2,
        status: "PUBLISHED",
      },
      select: { id: true },
    });
    templateId = template.id;

    vendorA = await createVendorFixture(
      VENDOR_A,
      new Date("2030-05-10T09:00:00.000Z"),
      new Date("2030-05-21T10:00:00.000Z"),
    );
    vendorB = await createVendorFixture(
      VENDOR_B,
      new Date("2030-02-10T09:00:00.000Z"),
      new Date("2030-02-16T10:00:00.000Z"),
    );
    await createVendorFixture(
      VENDOR_C,
      new Date("2029-01-10T09:00:00.000Z"),
      new Date("2029-05-01T10:00:00.000Z"),
    );
    vendorD = await createVendorFixture(
      VENDOR_D,
      new Date("2030-06-01T09:00:00.000Z"),
      null,
    );

    assessmentA1 = await createAssessmentFixture(template.id, {
      vendorId: vendorA.id,
      title: "A historical assessment",
      status: "COMPLETED",
      createdAt: new Date("2030-01-10T09:00:00.000Z"),
      updatedAt: new Date("2030-01-16T11:00:00.000Z"),
      sentAt: new Date("2030-01-11T09:00:00.000Z"),
      submittedAt: new Date("2030-01-15T10:00:00.000Z"),
      completedAt: new Date("2030-01-16T10:00:00.000Z"),
      score: 0.5,
      recurrence: "ANNUAL",
      nextRunAt: new Date("2030-06-30T12:00:00.000Z"),
      controlIds: [["mapped-control"]],
    });
    assessmentA2 = await createAssessmentFixture(template.id, {
      vendorId: vendorA.id,
      title: "A current assessment",
      status: "COMPLETED",
      createdAt: new Date("2030-05-01T09:00:00.000Z"),
      updatedAt: new Date("2030-05-21T11:00:00.000Z"),
      sentAt: new Date("2030-05-02T09:00:00.000Z"),
      submittedAt: new Date("2030-05-20T10:00:00.000Z"),
      completedAt: new Date("2030-05-21T10:00:00.000Z"),
      score: 0.8,
      controlIds: [["mapped-control"]],
    });
    assessmentB1 = await createAssessmentFixture(template.id, {
      vendorId: vendorB.id,
      title: "B earlier assessment",
      status: "COMPLETED",
      createdAt: new Date("2029-10-01T09:00:00.000Z"),
      updatedAt: new Date("2029-11-11T11:00:00.000Z"),
      sentAt: new Date("2029-10-02T09:00:00.000Z"),
      submittedAt: new Date("2029-11-10T10:00:00.000Z"),
      completedAt: new Date("2029-11-11T10:00:00.000Z"),
      score: 0.6,
      controlIds: [["mapped-control"]],
    });
    assessmentB2 = await createAssessmentFixture(template.id, {
      vendorId: vendorB.id,
      title: "B latest assessment",
      status: "COMPLETED",
      createdAt: new Date("2030-02-01T09:00:00.000Z"),
      updatedAt: new Date("2030-02-16T11:00:00.000Z"),
      sentAt: new Date("2030-02-02T09:00:00.000Z"),
      submittedAt: new Date("2030-02-15T10:00:00.000Z"),
      completedAt: new Date("2030-02-16T10:00:00.000Z"),
      score: 0.7,
      recurrence: "ANNUAL",
      nextRunAt: new Date("2030-08-01T12:00:00.000Z"),
      controlIds: [[]],
    });

    assessmentA3 = await createAssessmentFixture(template.id, {
      vendorId: vendorA.id,
      title: "A due soon",
      status: "SENT",
      createdAt: new Date("2030-06-01T09:00:00.000Z"),
      updatedAt: new Date("2030-06-14T10:00:00.000Z"),
      sentAt: new Date("2030-06-01T11:00:00.000Z"),
      dueDate: new Date("2030-06-20T12:00:00.000Z"),
      controlIds: [[], []],
    });
    assessmentA4 = await createAssessmentFixture(template.id, {
      vendorId: vendorA.id,
      title: "A in progress",
      status: "IN_PROGRESS",
      createdAt: new Date("2030-06-02T09:00:00.000Z"),
      updatedAt: new Date("2030-06-13T10:00:00.000Z"),
      sentAt: new Date("2030-06-02T11:00:00.000Z"),
      dueDate: new Date("2030-06-25T00:00:00.000Z"),
    });
    assessmentB3 = await createAssessmentFixture(template.id, {
      vendorId: vendorB.id,
      title: "B submitted",
      status: "SUBMITTED",
      createdAt: new Date("2030-06-03T09:00:00.000Z"),
      updatedAt: new Date("2030-06-12T10:00:00.000Z"),
      sentAt: new Date("2030-06-03T11:00:00.000Z"),
      submittedAt: new Date("2030-06-11T10:00:00.000Z"),
    });
    assessmentB4 = await createAssessmentFixture(template.id, {
      vendorId: vendorB.id,
      title: "B under review",
      status: "UNDER_REVIEW",
      createdAt: new Date("2030-06-04T09:00:00.000Z"),
      updatedAt: new Date("2030-06-11T10:00:00.000Z"),
      sentAt: new Date("2030-06-04T11:00:00.000Z"),
      submittedAt: new Date("2030-06-09T10:00:00.000Z"),
    });
    await createAssessmentFixture(template.id, {
      vendorId: vendorD.id,
      title: "D draft",
      status: "DRAFT",
      createdAt: new Date("2030-06-05T09:00:00.000Z"),
      updatedAt: new Date("2030-06-15T11:00:00.000Z"),
      dueDate: new Date("2030-06-18T12:00:00.000Z"),
      recurrence: "ANNUAL",
      nextRunAt: new Date("2030-06-19T12:00:00.000Z"),
    });

    const a3Questions = await prisma.assessmentQuestion.findMany({
      where: { assessmentId: assessmentA3.id },
      orderBy: { order: "asc" },
      select: { id: true },
    });
    await prisma.response.create({
      data: {
        assessmentId: assessmentA3.id,
        assessmentQuestionId: a3Questions[0]!.id,
        value: "YES",
      },
    });

    await createFindingFixture({
      assessmentId: assessmentA2.id,
      severity: "CRITICAL",
      status: "OPEN",
      createdAt: new Date("2030-06-05T10:00:00.000Z"),
    });
    await createFindingFixture({
      assessmentId: assessmentA2.id,
      severity: "CRITICAL",
      status: "OPEN",
      createdAt: new Date("2030-05-02T10:00:00.000Z"),
    });
    await createFindingFixture({
      assessmentId: assessmentA2.id,
      severity: "HIGH",
      status: "OPEN",
      createdAt: new Date("2030-04-15T10:00:00.000Z"),
    });
    await createFindingFixture({
      assessmentId: assessmentA2.id,
      severity: "LOW",
      status: "OPEN",
      createdAt: new Date("2030-03-10T10:00:00.000Z"),
    });
    await createFindingFixture({
      assessmentId: assessmentA2.id,
      severity: "MEDIUM",
      status: "REMEDIATED",
      createdAt: new Date("2030-05-05T10:00:00.000Z"),
      resolvedAt: new Date("2030-06-10T10:00:00.000Z"),
    });
    await createFindingFixture({
      assessmentId: assessmentA2.id,
      severity: "HIGH",
      status: "RISK_ACCEPTED",
      createdAt: new Date("2030-04-02T10:00:00.000Z"),
      resolvedAt: new Date("2030-06-02T10:00:00.000Z"),
    });
    await createFindingFixture({
      assessmentId: assessmentA2.id,
      severity: "MEDIUM",
      status: "OPEN",
      createdAt: new Date("2030-05-20T10:00:00.000Z"),
      resolvedAt: new Date("2030-06-12T10:00:00.000Z"),
    });
    await createFindingFixture({
      assessmentId: assessmentA2.id,
      severity: "LOW",
      status: "REMEDIATED",
      createdAt: new Date("2030-01-05T10:00:00.000Z"),
      resolvedAt: new Date("2030-02-20T10:00:00.000Z"),
    });
    await createFindingFixture({
      assessmentId: assessmentA2.id,
      severity: "MEDIUM",
      status: "REMEDIATED",
      createdAt: new Date("2029-06-20T10:00:00.000Z"),
      resolvedAt: new Date("2030-01-04T10:00:00.000Z"),
    });

    result = await getDashboardOverviewData({ now: NOW });
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  function fixtureCompletedSamples(): CompletedScoreSample[] {
    return [
      {
        assessmentId: assessmentA1.id,
        vendorId: vendorA.id,
        score: 0.5,
        completedAt: new Date("2030-01-16T10:00:00.000Z"),
      },
      {
        assessmentId: assessmentA2.id,
        vendorId: vendorA.id,
        score: 0.8,
        completedAt: new Date("2030-05-21T10:00:00.000Z"),
      },
      {
        assessmentId: assessmentB1.id,
        vendorId: vendorB.id,
        score: 0.6,
        completedAt: new Date("2029-11-11T10:00:00.000Z"),
      },
      {
        assessmentId: assessmentB2.id,
        vendorId: vendorB.id,
        score: 0.7,
        completedAt: new Date("2030-02-16T10:00:00.000Z"),
      },
    ];
  }

  it("computes summary metrics against the configured scoring threshold", async () => {
    const scoringSettings = await getScoringSettings();
    const combinedSamples = [
      ...baselineCompletedSamples,
      ...fixtureCompletedSamples(),
    ];
    const vendorSummary = await getDashboardVendorSummary({ now: NOW });

    expect(vendorSummary.vendorCount).toBe(result.vendorCount);
    expect(vendorSummary.vendorsAddedThisQuarter).toBe(
      result.vendorsAddedThisQuarter,
    );
    expect(result.vendorCount - baseline.vendorCount).toBe(4);
    expect(
      result.vendorsAddedThisQuarter - baseline.vendorsAddedThisQuarter,
    ).toBe(2);
    expect(result.openFindings - baseline.openFindings).toBe(5);
    expect(
      result.findingsClosedThisMonth - baseline.findingsClosedThisMonth,
    ).toBe(2);
    expect(result.assessmentsInFlight - baseline.assessmentsInFlight).toBe(4);
    expect(result.awaitingVendor - baseline.awaitingVendor).toBe(1);
    expect(result.averageScorePercent).toBe(
      computeAverageLatestCompletedScorePercent(combinedSamples),
    );
    expect(result.averageScoreQuarterDeltaPoints).toBe(
      computeQuarterAverageDeltaPoints(combinedSamples, NOW),
    );
    if (baselineCompletedSamples.length === 0) {
      expect(result.averageScorePercent).toBe(75);
      expect(result.averageScoreQuarterDeltaPoints).toBe(15);
    }
    expect(result.targetScorePercent).toBe(
      Math.round(scoringSettings.ragThresholds.green * 100),
    );
  });

  it("matches the vendor list summary cards to the dashboard overview", async () => {
    const stats = await getVendorListStats(NOW);

    expect(stats.totalVendors).toBe(result.vendorCount);
    expect(stats.vendorsAddedThisQuarter).toBe(result.vendorsAddedThisQuarter);
    expect(stats.neverAssessedVendors).toBe(result.coverage.neverAssessed);
    expect(stats.assessedVendors).toBe(
      result.vendorCount - result.coverage.neverAssessed,
    );
    expect(stats.averageScorePercent).toBe(result.averageScorePercent);
    expect(stats.averageScoreQuarterDeltaPoints).toBe(
      result.averageScoreQuarterDeltaPoints,
    );
  });

  it("groups open findings by severity", () => {
    expect(
      result.openFindingsBySeverity.CRITICAL -
        baseline.openFindingsBySeverity.CRITICAL,
    ).toBe(2);
    expect(
      result.openFindingsBySeverity.HIGH - baseline.openFindingsBySeverity.HIGH,
    ).toBe(1);
    expect(
      result.openFindingsBySeverity.MEDIUM -
        baseline.openFindingsBySeverity.MEDIUM,
    ).toBe(1);
    expect(
      result.openFindingsBySeverity.LOW - baseline.openFindingsBySeverity.LOW,
    ).toBe(1);
  });

  it("returns the trailing twelve month score trend", () => {
    const combinedSamples = [
      ...baselineCompletedSamples,
      ...fixtureCompletedSamples(),
    ];
    const expectedTrend = computeLatestCompletedScoreTrend(
      combinedSamples,
      lastTwelveUtcMonthStarts(NOW),
    );

    expect(result.scoreTrend).toEqual(expectedTrend);
    if (baselineCompletedSamples.length === 0) {
      expect(result.scoreTrend).toEqual([
        { month: "2029-07", averageScore: null },
        { month: "2029-08", averageScore: null },
        { month: "2029-09", averageScore: null },
        { month: "2029-10", averageScore: null },
        { month: "2029-11", averageScore: 60 },
        { month: "2029-12", averageScore: 60 },
        { month: "2030-01", averageScore: 55 },
        { month: "2030-02", averageScore: 60 },
        { month: "2030-03", averageScore: 60 },
        { month: "2030-04", averageScore: 60 },
        { month: "2030-05", averageScore: 75 },
        { month: "2030-06", averageScore: 75 },
      ]);
    }
  });

  it("returns monthly created and resolved finding counts", () => {
    const baselineByMonth = new Map(
      baseline.findingsTrend.map((point) => [point.month, point]),
    );
    const deltas = result.findingsTrend.map((point) => {
      const before = baselineByMonth.get(point.month);
      return {
        month: point.month,
        newCount: point.newCount - (before?.newCount ?? 0),
        resolvedCount: point.resolvedCount - (before?.resolvedCount ?? 0),
      };
    });

    expect(deltas).toEqual([
      { month: "2029-07", newCount: 0, resolvedCount: 0 },
      { month: "2029-08", newCount: 0, resolvedCount: 0 },
      { month: "2029-09", newCount: 0, resolvedCount: 0 },
      { month: "2029-10", newCount: 0, resolvedCount: 0 },
      { month: "2029-11", newCount: 0, resolvedCount: 0 },
      { month: "2029-12", newCount: 0, resolvedCount: 0 },
      { month: "2030-01", newCount: 1, resolvedCount: 1 },
      { month: "2030-02", newCount: 0, resolvedCount: 1 },
      { month: "2030-03", newCount: 1, resolvedCount: 0 },
      { month: "2030-04", newCount: 2, resolvedCount: 0 },
      { month: "2030-05", newCount: 3, resolvedCount: 0 },
      { month: "2030-06", newCount: 1, resolvedCount: 2 },
    ]);
  });

  it("returns recent non-draft assessment activity dates", async () => {
    const since = new Date("2030-06-01T00:00:00.000Z");
    const activityDates = await listRecentAssessmentActivityDates(since);

    expect(activityDates).toContainEqual(new Date("2030-06-01T09:00:00.000Z"));
    expect(activityDates).toContainEqual(new Date("2030-06-04T09:00:00.000Z"));
    expect(activityDates).not.toContainEqual(
      new Date("2030-06-05T09:00:00.000Z"),
    );
    expect(activityDates).not.toContainEqual(
      new Date("2030-05-01T09:00:00.000Z"),
    );
    expect(
      activityDates.every((date) => date.getTime() >= since.getTime()),
    ).toBe(true);
  });

  it("returns up to ten recent non-draft assessments", () => {
    const recentIds = result.recentAssessments.map(
      (assessment) => assessment.id,
    );
    expect(recentIds.slice(0, 8)).toEqual([
      assessmentA3.id,
      assessmentA4.id,
      assessmentB3.id,
      assessmentB4.id,
      assessmentA2.id,
      assessmentB2.id,
      assessmentA1.id,
      assessmentB1.id,
    ]);
    expect(recentIds.length).toBeLessThanOrEqual(10);

    const mostRecent = result.recentAssessments[0]!;
    expect(mostRecent.vendorName).toBe(VENDOR_A);
    expect(mostRecent.templateName).toBe(TEMPLATE_NAME);
    expect(mostRecent.templateVersion).toBe(2);
    expect(mostRecent.status).toBe("SENT");
    expect(mostRecent.progressPercent).toBe(50);
    expect(mostRecent.score).toBeNull();
    expect(mostRecent.lastActivityAt).toEqual(
      new Date("2030-06-14T10:00:00.000Z"),
    );
    expect(result.recentAssessments[4]!.score).toBe(0.8);
  });

  it("returns upcoming assessment due dates and recurrences within thirty days", () => {
    expect(result.upcomingReviews).toEqual([
      {
        assessmentId: assessmentA3.id,
        vendorId: vendorA.id,
        vendorName: VENDOR_A,
        title: "A due soon",
        date: new Date("2030-06-20T12:00:00.000Z"),
        daysUntil: 5,
        kind: "due",
      },
      {
        assessmentId: assessmentA4.id,
        vendorId: vendorA.id,
        vendorName: VENDOR_A,
        title: "A in progress",
        date: new Date("2030-06-25T00:00:00.000Z"),
        daysUntil: 10,
        kind: "due",
      },
      {
        assessmentId: assessmentA1.id,
        vendorId: vendorA.id,
        vendorName: VENDOR_A,
        title: "A historical assessment",
        date: new Date("2030-06-30T12:00:00.000Z"),
        daysUntil: 15,
        kind: "recurrence",
      },
    ]);
  });

  it("computes coverage from last assessment activity and latest scored mapping", async () => {
    const portfolioCoverage = await getPortfolioCoverage({ now: NOW });
    expect(portfolioCoverage).toEqual(result.coverage);
    expect(result.coverage.totalVendors - baseline.coverage.totalVendors).toBe(
      4,
    );
    expect(
      result.coverage.assessedInLast12Months -
        baseline.coverage.assessedInLast12Months,
    ).toBe(2);
    expect(
      result.coverage.notAssessedInLast12Months -
        baseline.coverage.notAssessedInLast12Months,
    ).toBe(1);
    expect(
      result.coverage.neverAssessed - baseline.coverage.neverAssessed,
    ).toBe(1);
    expect(
      result.coverage.mappedToFramework - baseline.coverage.mappedToFramework,
    ).toBe(1);
  });

  it("uses an exact twelve-month coverage cutoff", async () => {
    await createVendorFixture(
      VENDOR_RECENT_CUTOFF,
      new Date("2029-01-01T00:00:00.000Z"),
      new Date("2029-06-15T12:00:00.000Z"),
    );
    await createVendorFixture(
      VENDOR_STALE_CUTOFF,
      new Date("2029-01-01T00:00:00.000Z"),
      new Date("2029-06-15T11:59:59.999Z"),
    );

    const cutoffResult = await getDashboardOverviewData({ now: NOW });

    expect(
      cutoffResult.coverage.totalVendors - result.coverage.totalVendors,
    ).toBe(2);
    expect(
      cutoffResult.coverage.assessedInLast12Months -
        result.coverage.assessedInLast12Months,
    ).toBe(1);
    expect(
      cutoffResult.coverage.notAssessedInLast12Months -
        result.coverage.notAssessedInLast12Months,
    ).toBe(1);
    expect(
      cutoffResult.coverage.neverAssessed - result.coverage.neverAssessed,
    ).toBe(0);
  });

  it("clamps the twelve-month cutoff on a leap day", async () => {
    const leapNow = new Date("2028-02-29T12:00:00.000Z");
    const before = await getDashboardOverviewData({ now: leapNow });
    await createVendorFixture(
      VENDOR_LEAP,
      new Date("2027-01-01T00:00:00.000Z"),
      new Date("2027-02-28T12:00:00.000Z"),
    );

    const after = await getDashboardOverviewData({ now: leapNow });

    expect(
      after.coverage.assessedInLast12Months -
        before.coverage.assessedInLast12Months,
    ).toBe(1);
  });

  it("handles upcoming review window boundaries and caps the list", async () => {
    const boundaryVendor = await createVendorFixture(
      VENDOR_BOUNDARY,
      new Date("2030-01-01T00:00:00.000Z"),
      null,
    );
    const earlierToday = await createAssessmentFixture(templateId, {
      vendorId: boundaryVendor.id,
      title: "Boundary earlier today",
      status: "SENT",
      createdAt: new Date("2030-05-01T09:00:00.000Z"),
      updatedAt: new Date("2030-05-01T09:00:00.000Z"),
      sentAt: new Date("2030-05-01T09:00:00.000Z"),
      dueDate: new Date("2030-06-15T06:00:00.000Z"),
    });
    const exactThirtyDays = await createAssessmentFixture(templateId, {
      vendorId: boundaryVendor.id,
      title: "Boundary thirty days",
      status: "SENT",
      createdAt: new Date("2030-05-02T09:00:00.000Z"),
      updatedAt: new Date("2030-05-02T09:00:00.000Z"),
      sentAt: new Date("2030-05-02T09:00:00.000Z"),
      dueDate: new Date("2030-07-15T00:00:00.000Z"),
    });
    const beyondWindow = await createAssessmentFixture(templateId, {
      vendorId: boundaryVendor.id,
      title: "Boundary beyond window",
      status: "SENT",
      createdAt: new Date("2030-05-03T09:00:00.000Z"),
      updatedAt: new Date("2030-05-03T09:00:00.000Z"),
      sentAt: new Date("2030-05-03T09:00:00.000Z"),
      dueDate: new Date("2030-07-15T12:00:00.000Z"),
    });

    const firstBoundaryResult = await getDashboardOverviewData({ now: NOW });
    expect(
      firstBoundaryResult.upcomingReviews.map((review) => review.assessmentId),
    ).toEqual([
      earlierToday.id,
      assessmentA3.id,
      assessmentA4.id,
      assessmentA1.id,
      exactThirtyDays.id,
    ]);
    expect(
      firstBoundaryResult.upcomingReviews.map((review) => review.daysUntil),
    ).toEqual([0, 5, 10, 15, 30]);
    expect(
      firstBoundaryResult.upcomingReviews.some(
        (review) => review.assessmentId === beyondWindow.id,
      ),
    ).toBe(false);

    const oneDayAway = await createAssessmentFixture(templateId, {
      vendorId: boundaryVendor.id,
      title: "Boundary one day",
      status: "SENT",
      createdAt: new Date("2030-05-04T09:00:00.000Z"),
      updatedAt: new Date("2030-05-04T09:00:00.000Z"),
      sentAt: new Date("2030-05-04T09:00:00.000Z"),
      dueDate: new Date("2030-06-16T00:00:00.000Z"),
    });
    const twoDaysAway = await createAssessmentFixture(templateId, {
      vendorId: boundaryVendor.id,
      title: "Boundary two days",
      status: "SENT",
      createdAt: new Date("2030-05-05T09:00:00.000Z"),
      updatedAt: new Date("2030-05-05T09:00:00.000Z"),
      sentAt: new Date("2030-05-05T09:00:00.000Z"),
      dueDate: new Date("2030-06-17T00:00:00.000Z"),
    });

    const cappedBoundaryResult = await getDashboardOverviewData({ now: NOW });
    expect(cappedBoundaryResult.upcomingReviews).toHaveLength(5);
    expect(
      cappedBoundaryResult.upcomingReviews.map((review) => review.assessmentId),
    ).toEqual([
      earlierToday.id,
      oneDayAway.id,
      twoDaysAway.id,
      assessmentA3.id,
      assessmentA4.id,
    ]);
  });

  it("orders recent assessments across all activity timestamps and caps at ten", async () => {
    const bulkVendor = await createVendorFixture(
      VENDOR_BULK,
      new Date("2030-01-01T00:00:00.000Z"),
      null,
    );
    const targetAssessment = await createAssessmentFixture(templateId, {
      vendorId: bulkVendor.id,
      title: "Bulk target with newer completion",
      status: "COMPLETED",
      createdAt: new Date("2030-01-01T00:00:00.000Z"),
      updatedAt: new Date("2030-01-01T00:00:00.000Z"),
      submittedAt: new Date("2030-06-16T09:00:00.000Z"),
      completedAt: new Date("2030-06-16T10:00:00.000Z"),
    });
    const fillerAssessments: AssessmentFixture[] = [];
    for (let index = 0; index < 25; index += 1) {
      const timestamp = new Date(Date.UTC(2030, 5, 14, 11, 0, index));
      fillerAssessments.push(
        await createAssessmentFixture(templateId, {
          vendorId: bulkVendor.id,
          title: `Bulk filler ${index}`,
          status: "SENT",
          createdAt: timestamp,
          updatedAt: timestamp,
          sentAt: timestamp,
        }),
      );
    }

    const bulkResult = await getDashboardOverviewData({ now: NOW });
    expect(bulkResult.recentAssessments).toHaveLength(10);
    expect(
      bulkResult.recentAssessments.map((assessment) => assessment.id),
    ).toEqual([
      targetAssessment.id,
      fillerAssessments[24]!.id,
      fillerAssessments[23]!.id,
      fillerAssessments[22]!.id,
      fillerAssessments[21]!.id,
      fillerAssessments[20]!.id,
      fillerAssessments[19]!.id,
      fillerAssessments[18]!.id,
      fillerAssessments[17]!.id,
      fillerAssessments[16]!.id,
    ]);
  });
});
