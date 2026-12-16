import { type FindingStatus } from "../prisma/generated/prisma/client";

export type CompletedScoreSample = {
  assessmentId: string;
  vendorId: string;
  score: number;
  completedAt: Date;
};

export type FindingTrendSample = {
  status: FindingStatus;
  createdAt: Date;
  resolvedAt: Date | null;
};

export type MonthlyScoreTrendPoint = {
  month: string;
  averageScore: number | null;
};

export type MonthlyFindingTrendPoint = {
  month: string;
  newCount: number;
  resolvedCount: number;
};

export type AssessmentActivityTimestamps = {
  createdAt: Date;
  updatedAt: Date;
  sentAt: Date | null;
  submittedAt: Date | null;
  completedAt: Date | null;
};

const MONTHS_IN_TREND = 12;

export function startOfUtcMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export function addUtcMonths(date: Date, months: number): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
  );
}

export function startOfUtcQuarter(date: Date): Date {
  const quarterMonth = Math.floor(date.getUTCMonth() / 3) * 3;
  return new Date(Date.UTC(date.getUTCFullYear(), quarterMonth, 1));
}

export function subtractUtcMonthsClamped(date: Date, months: number): Date {
  const totalMonths = date.getUTCFullYear() * 12 + date.getUTCMonth() - months;
  const year = Math.floor(totalMonths / 12);
  const month = ((totalMonths % 12) + 12) % 12;
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(date.getUTCDate(), lastDayOfMonth);
  return new Date(
    Date.UTC(
      year,
      month,
      day,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}

export function monthKeyUtc(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(
    2,
    "0",
  )}`;
}

export function lastTwelveUtcMonthStarts(now: Date): Date[] {
  const currentMonth = startOfUtcMonth(now);
  const months: Date[] = [];
  for (let offset = MONTHS_IN_TREND - 1; offset >= 0; offset -= 1) {
    months.push(addUtcMonths(currentMonth, -offset));
  }
  return months;
}

function compareCompletedScoreSamples(
  first: CompletedScoreSample,
  second: CompletedScoreSample,
): number {
  const completedAtDifference =
    first.completedAt.getTime() - second.completedAt.getTime();
  if (completedAtDifference !== 0) {
    return completedAtDifference;
  }
  return first.assessmentId.localeCompare(second.assessmentId);
}

function averageLatestCompletedScorePercent(
  samples: CompletedScoreSample[],
): number | null {
  if (samples.length === 0) {
    return null;
  }
  const sorted = [...samples].sort(compareCompletedScoreSamples);
  const latestByVendor = new Map<string, CompletedScoreSample>();
  for (const sample of sorted) {
    latestByVendor.set(sample.vendorId, sample);
  }
  if (latestByVendor.size === 0) {
    return null;
  }
  let total = 0;
  for (const sample of latestByVendor.values()) {
    total += sample.score;
  }
  return Math.round((total / latestByVendor.size) * 100);
}

export function computeAverageLatestCompletedScorePercent(
  samples: CompletedScoreSample[],
): number | null {
  return averageLatestCompletedScorePercent(samples);
}

export function computeLatestCompletedScoreTrend(
  samples: CompletedScoreSample[],
  monthStarts: Date[],
): MonthlyScoreTrendPoint[] {
  return monthStarts.map((monthStart) => {
    const nextMonthStart = addUtcMonths(monthStart, 1);
    const upToMonthEnd = samples.filter(
      (sample) => sample.completedAt < nextMonthStart,
    );
    return {
      month: monthKeyUtc(monthStart),
      averageScore: averageLatestCompletedScorePercent(upToMonthEnd),
    };
  });
}

function averageScoreRatio(samples: CompletedScoreSample[]): number | null {
  if (samples.length === 0) {
    return null;
  }
  const total = samples.reduce((sum, sample) => sum + sample.score, 0);
  return total / samples.length;
}

export function computeQuarterAverageDeltaPoints(
  samples: CompletedScoreSample[],
  now: Date,
): number | null {
  const currentQuarterStart = startOfUtcQuarter(now);
  const nextQuarterStart = addUtcMonths(currentQuarterStart, 3);
  const previousQuarterStart = addUtcMonths(currentQuarterStart, -3);

  const currentSamples = samples.filter(
    (sample) =>
      sample.completedAt >= currentQuarterStart &&
      sample.completedAt < nextQuarterStart,
  );
  const previousSamples = samples.filter(
    (sample) =>
      sample.completedAt >= previousQuarterStart &&
      sample.completedAt < currentQuarterStart,
  );
  const currentAverage = averageScoreRatio(currentSamples);
  const previousAverage = averageScoreRatio(previousSamples);
  if (currentAverage === null || previousAverage === null) {
    return null;
  }
  return Math.round((currentAverage - previousAverage) * 100);
}

export function computeFindingTrend(
  samples: FindingTrendSample[],
  monthStarts: Date[],
): MonthlyFindingTrendPoint[] {
  const monthKeys = new Set(monthStarts.map(monthKeyUtc));
  const countsByMonth = new Map<
    string,
    { newCount: number; resolvedCount: number }
  >();
  for (const monthStart of monthStarts) {
    countsByMonth.set(monthKeyUtc(monthStart), {
      newCount: 0,
      resolvedCount: 0,
    });
  }

  for (const sample of samples) {
    const createdMonth = monthKeyUtc(sample.createdAt);
    if (monthKeys.has(createdMonth)) {
      const counts = countsByMonth.get(createdMonth)!;
      counts.newCount += 1;
    }
    const isResolved =
      sample.status === "REMEDIATED" || sample.status === "RISK_ACCEPTED";
    if (isResolved && sample.resolvedAt) {
      const resolvedMonth = monthKeyUtc(sample.resolvedAt);
      if (monthKeys.has(resolvedMonth)) {
        const counts = countsByMonth.get(resolvedMonth)!;
        counts.resolvedCount += 1;
      }
    }
  }

  return monthStarts.map((monthStart) => {
    const month = monthKeyUtc(monthStart);
    return {
      month,
      ...countsByMonth.get(month)!,
    };
  });
}

export function resolveAssessmentActivityAt(
  assessment: AssessmentActivityTimestamps,
): Date {
  let latest = assessment.createdAt;
  for (const candidate of [
    assessment.updatedAt,
    assessment.sentAt,
    assessment.submittedAt,
    assessment.completedAt,
  ]) {
    if (candidate && candidate.getTime() > latest.getTime()) {
      latest = candidate;
    }
  }
  return latest;
}
