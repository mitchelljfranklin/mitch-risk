import {
  type AssessmentStatus,
  type FindingStatus,
  type RiskWeight,
} from "../../prisma/generated/prisma/client";

import { getAssessmentProgressByIds } from "@/lib/db/assessments";
import { assessmentTimestamp } from "@/lib/latest-assessment";
import {
  addUtcMonths,
  computeAverageLatestCompletedScorePercent,
  computeFindingTrend,
  computeLatestCompletedScoreTrend,
  computeQuarterAverageDeltaPoints,
  lastTwelveUtcMonthStarts,
  resolveAssessmentActivityAt,
  startOfUtcDay,
  startOfUtcMonth,
  startOfUtcQuarter,
  subtractUtcMonthsClamped,
  type CompletedScoreSample,
  type MonthlyFindingTrendPoint,
  type MonthlyScoreTrendPoint,
} from "@/lib/dashboard-overview";
import { prisma } from "@/lib/prisma";
import { getScoringSettings } from "@/lib/settings";

const IN_FLIGHT_STATUSES: AssessmentStatus[] = [
  "SENT",
  "IN_PROGRESS",
  "SUBMITTED",
  "UNDER_REVIEW",
];
const AWAITING_VENDOR_STATUS: AssessmentStatus = "SENT";
const RESOLVED_FINDING_STATUSES: FindingStatus[] = [
  "REMEDIATED",
  "RISK_ACCEPTED",
];
const REVIEW_DUE_STATUSES: AssessmentStatus[] = ["SENT", "IN_PROGRESS"];
const RECENT_ASSESSMENT_LIMIT = 10;
const UPCOMING_REVIEW_LIMIT = 5;
const UPCOMING_REVIEW_DAYS = 30;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export type DashboardRecentAssessment = {
  id: string;
  title: string;
  status: AssessmentStatus;
  score: number | null;
  vendorId: string;
  vendorName: string;
  templateName: string | null;
  templateVersion: number | null;
  progressPercent: number;
  lastActivityAt: Date;
};

export type DashboardUpcomingReview = {
  assessmentId: string;
  vendorId: string;
  vendorName: string;
  title: string;
  date: Date;
  daysUntil: number;
  kind: "due" | "recurrence";
};

export type DashboardCoverage = {
  totalVendors: number;
  assessedInLast12Months: number;
  notAssessedInLast12Months: number;
  neverAssessed: number;
  mappedToFramework: number;
};

type CoverageVendor = {
  lastAssessedAt: Date | null;
};

type CoverageScoredAssessment = {
  id: string;
  vendorId: string;
  submittedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  questions: { controlIds: string[] }[];
};

export type DashboardVendorSummary = {
  vendorCount: number;
  vendorsAddedThisQuarter: number;
};

export type DashboardOverviewData = DashboardVendorSummary & {
  openFindings: number;
  openFindingsBySeverity: Record<RiskWeight, number>;
  findingsClosedThisMonth: number;
  assessmentsInFlight: number;
  awaitingVendor: number;
  averageScorePercent: number | null;
  averageScoreQuarterDeltaPoints: number | null;
  targetScorePercent: number;
  scoreTrend: MonthlyScoreTrendPoint[];
  findingsTrend: MonthlyFindingTrendPoint[];
  recentAssessments: DashboardRecentAssessment[];
  upcomingReviews: DashboardUpcomingReview[];
  coverage: DashboardCoverage;
};

function countVendorsAddedInQuarter(
  vendors: { createdAt: Date }[],
  currentQuarterStart: Date,
  nextQuarterStart: Date,
): number {
  return vendors.filter(
    (vendor) =>
      vendor.createdAt >= currentQuarterStart &&
      vendor.createdAt < nextQuarterStart,
  ).length;
}

export async function getDashboardVendorSummary(
  options: { now?: Date } = {},
): Promise<DashboardVendorSummary> {
  const now = options.now ?? new Date();
  const currentQuarterStart = startOfUtcQuarter(now);
  const nextQuarterStart = addUtcMonths(currentQuarterStart, 3);
  const vendors = await prisma.vendor.findMany({
    select: { createdAt: true },
  });
  return {
    vendorCount: vendors.length,
    vendorsAddedThisQuarter: countVendorsAddedInQuarter(
      vendors,
      currentQuarterStart,
      nextQuarterStart,
    ),
  };
}

export async function listRecentAssessmentActivityDates(
  since: Date,
): Promise<Date[]> {
  const assessments = await prisma.assessment.findMany({
    where: {
      createdAt: { gte: since },
      status: { not: "DRAFT" },
    },
    select: { createdAt: true },
  });
  return assessments.map((assessment) => assessment.createdAt);
}

function countMappedVendors(
  scoredAssessments: CoverageScoredAssessment[],
): number {
  const latestScoredAssessmentByVendor = new Map<
    string,
    {
      assessmentId: string;
      timestamp: Date;
      mappedToFramework: boolean;
    }
  >();
  for (const assessment of scoredAssessments) {
    const timestamp =
      assessment.submittedAt ?? assessment.completedAt ?? assessment.createdAt;
    const existing = latestScoredAssessmentByVendor.get(assessment.vendorId);
    const isLater =
      !existing ||
      timestamp.getTime() > existing.timestamp.getTime() ||
      (timestamp.getTime() === existing.timestamp.getTime() &&
        assessment.id.localeCompare(existing.assessmentId) > 0);
    if (isLater) {
      latestScoredAssessmentByVendor.set(assessment.vendorId, {
        assessmentId: assessment.id,
        timestamp,
        mappedToFramework: assessment.questions.some(
          (question) => question.controlIds.length > 0,
        ),
      });
    }
  }
  let mappedToFramework = 0;
  for (const assessment of latestScoredAssessmentByVendor.values()) {
    if (assessment.mappedToFramework) {
      mappedToFramework += 1;
    }
  }
  return mappedToFramework;
}

function computeCoverage(
  vendors: CoverageVendor[],
  scoredAssessments: CoverageScoredAssessment[],
  now: Date,
): DashboardCoverage {
  const twelveMonthsAgo = subtractUtcMonthsClamped(now, 12);
  let assessedInLast12Months = 0;
  let notAssessedInLast12Months = 0;
  let neverAssessed = 0;
  for (const vendor of vendors) {
    if (vendor.lastAssessedAt === null) {
      neverAssessed += 1;
      continue;
    }
    if (vendor.lastAssessedAt >= twelveMonthsAgo) {
      assessedInLast12Months += 1;
    } else {
      notAssessedInLast12Months += 1;
    }
  }
  return {
    totalVendors: vendors.length,
    assessedInLast12Months,
    notAssessedInLast12Months,
    neverAssessed,
    mappedToFramework: countMappedVendors(scoredAssessments),
  };
}

export async function getPortfolioCoverage(
  options: { now?: Date } = {},
): Promise<DashboardCoverage> {
  const now = options.now ?? new Date();
  const [vendors, scoredAssessments] = await Promise.all([
    prisma.vendor.findMany({ select: { lastAssessedAt: true } }),
    prisma.assessment.findMany({
      where: {
        status: { notIn: ["DRAFT", "SENT", "IN_PROGRESS"] },
        score: { not: null },
      },
      select: {
        id: true,
        vendorId: true,
        submittedAt: true,
        completedAt: true,
        createdAt: true,
        questions: { select: { controlIds: true } },
      },
    }),
  ]);
  return computeCoverage(vendors, scoredAssessments, now);
}

export async function getDashboardOverviewData(
  options: { now?: Date } = {},
): Promise<DashboardOverviewData> {
  const now = options.now ?? new Date();
  const currentMonthStart = startOfUtcMonth(now);
  const nextMonthStart = addUtcMonths(currentMonthStart, 1);
  const currentQuarterStart = startOfUtcQuarter(now);
  const nextQuarterStart = addUtcMonths(currentQuarterStart, 3);
  const monthStarts = lastTwelveUtcMonthStarts(now);
  const trendStart = monthStarts[0]!;
  const trendEnd = addUtcMonths(monthStarts[monthStarts.length - 1]!, 1);
  const todayStart = startOfUtcDay(now);
  const upcomingHorizon = new Date(todayStart);
  upcomingHorizon.setUTCDate(
    upcomingHorizon.getUTCDate() + UPCOMING_REVIEW_DAYS,
  );

  const [
    vendors,
    scoringSettings,
    assessmentsInFlight,
    awaitingVendor,
    openFindings,
    findingsClosedThisMonth,
    findingSamples,
    completedAssessments,
    recentCandidates,
    upcomingDueAssessments,
    upcomingRecurringAssessments,
    scoredAssessmentsForCoverage,
    openFindingsBySeverity,
  ] = await Promise.all([
    prisma.vendor.findMany({
      select: { id: true, createdAt: true, lastAssessedAt: true },
    }),
    getScoringSettings(),
    prisma.assessment.count({
      where: { status: { in: IN_FLIGHT_STATUSES } },
    }),
    prisma.assessment.count({ where: { status: AWAITING_VENDOR_STATUS } }),
    prisma.finding.count({ where: { status: "OPEN" } }),
    prisma.finding.count({
      where: {
        status: { in: RESOLVED_FINDING_STATUSES },
        resolvedAt: { gte: currentMonthStart, lt: nextMonthStart },
      },
    }),
    prisma.finding.findMany({
      where: {
        OR: [
          { createdAt: { gte: trendStart, lt: trendEnd } },
          {
            status: { in: RESOLVED_FINDING_STATUSES },
            resolvedAt: { gte: trendStart, lt: trendEnd },
          },
        ],
      },
      select: { status: true, createdAt: true, resolvedAt: true },
    }),
    prisma.assessment.findMany({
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
    }),
    prisma.assessment.findMany({
      where: { status: { not: "DRAFT" } },
      select: {
        id: true,
        title: true,
        status: true,
        score: true,
        createdAt: true,
        updatedAt: true,
        sentAt: true,
        submittedAt: true,
        completedAt: true,
        vendor: { select: { id: true, name: true } },
        template: { select: { name: true, version: true } },
      },
    }),
    prisma.assessment.findMany({
      where: {
        status: { in: REVIEW_DUE_STATUSES },
        dueDate: { gte: todayStart, lte: upcomingHorizon },
      },
      select: {
        id: true,
        title: true,
        dueDate: true,
        vendorId: true,
        vendor: { select: { name: true } },
      },
    }),
    prisma.assessment.findMany({
      where: {
        status: { not: "DRAFT" },
        recurrence: { not: "NONE" },
        nextRunAt: { gte: todayStart, lte: upcomingHorizon },
      },
      select: {
        id: true,
        title: true,
        nextRunAt: true,
        vendorId: true,
        vendor: { select: { name: true } },
      },
    }),
    prisma.assessment.findMany({
      where: {
        status: { notIn: ["DRAFT", "SENT", "IN_PROGRESS"] },
        score: { not: null },
      },
      select: {
        id: true,
        vendorId: true,
        submittedAt: true,
        completedAt: true,
        createdAt: true,
        questions: { select: { controlIds: true } },
      },
    }),
    prisma.finding.groupBy({
      by: ["severity"],
      where: { status: "OPEN" },
      _count: { _all: true },
    }),
  ]);

  const completedSamples: CompletedScoreSample[] = completedAssessments
    .map((assessment) => {
      const completedAt = new Date(assessmentTimestamp(assessment));
      if (assessment.score === null) {
        return null;
      }
      if (completedAt.getTime() > now.getTime()) {
        return null;
      }
      return {
        assessmentId: assessment.id,
        vendorId: assessment.vendorId,
        score: assessment.score,
        completedAt,
      };
    })
    .filter((sample): sample is CompletedScoreSample => sample !== null);

  const recentAssessmentCandidates = recentCandidates
    .map((assessment) => ({
      id: assessment.id,
      title: assessment.title,
      status: assessment.status,
      score: assessment.score,
      vendorId: assessment.vendor.id,
      vendorName: assessment.vendor.name,
      templateName: assessment.template?.name ?? null,
      templateVersion: assessment.template?.version ?? null,
      lastActivityAt: resolveAssessmentActivityAt(assessment),
    }))
    .sort(
      (first, second) =>
        second.lastActivityAt.getTime() - first.lastActivityAt.getTime() ||
        second.id.localeCompare(first.id),
    )
    .slice(0, RECENT_ASSESSMENT_LIMIT);
  const progressByAssessment = await getAssessmentProgressByIds(
    recentAssessmentCandidates.map((assessment) => assessment.id),
  );
  const recentAssessments: DashboardRecentAssessment[] =
    recentAssessmentCandidates.map((assessment) => ({
      ...assessment,
      progressPercent: progressByAssessment.get(assessment.id)?.percent ?? 0,
    }));

  const daysUntil = (date: Date) => {
    const dateStart = startOfUtcDay(date);
    const difference = Math.round(
      (dateStart.getTime() - todayStart.getTime()) / MILLISECONDS_PER_DAY,
    );
    return Math.max(0, difference);
  };
  const upcomingReviews: DashboardUpcomingReview[] = [
    ...upcomingDueAssessments.map((assessment) => ({
      assessmentId: assessment.id,
      vendorId: assessment.vendorId,
      vendorName: assessment.vendor.name,
      title: assessment.title,
      date: assessment.dueDate as Date,
      daysUntil: daysUntil(assessment.dueDate as Date),
      kind: "due" as const,
    })),
    ...upcomingRecurringAssessments.map((assessment) => ({
      assessmentId: assessment.id,
      vendorId: assessment.vendorId,
      vendorName: assessment.vendor.name,
      title: assessment.title,
      date: assessment.nextRunAt as Date,
      daysUntil: daysUntil(assessment.nextRunAt as Date),
      kind: "recurrence" as const,
    })),
  ]
    .sort((first, second) => first.date.getTime() - second.date.getTime())
    .slice(0, UPCOMING_REVIEW_LIMIT);

  const openBySeverity: Record<RiskWeight, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
  };
  for (const row of openFindingsBySeverity) {
    openBySeverity[row.severity] = row._count._all;
  }

  return {
    vendorCount: vendors.length,
    vendorsAddedThisQuarter: countVendorsAddedInQuarter(
      vendors,
      currentQuarterStart,
      nextQuarterStart,
    ),
    openFindings,
    openFindingsBySeverity: openBySeverity,
    findingsClosedThisMonth,
    assessmentsInFlight,
    awaitingVendor,
    averageScorePercent:
      computeAverageLatestCompletedScorePercent(completedSamples),
    averageScoreQuarterDeltaPoints: computeQuarterAverageDeltaPoints(
      completedSamples,
      now,
    ),
    targetScorePercent: Math.round(scoringSettings.ragThresholds.green * 100),
    scoreTrend: computeLatestCompletedScoreTrend(completedSamples, monthStarts),
    findingsTrend: computeFindingTrend(findingSamples, monthStarts),
    recentAssessments,
    upcomingReviews,
    coverage: computeCoverage(vendors, scoredAssessmentsForCoverage, now),
  };
}
