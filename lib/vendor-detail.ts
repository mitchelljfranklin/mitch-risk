import { utcDayStartOf } from "@/lib/calendar-dates";

export type ScoreTrendPoint = {
  id: string;
  title: string;
  score: number;
  date: Date;
};

export type InherentRiskLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export function computeInherentRisk(vendor: {
  tier: string | null;
  dataSensitivity: string | null;
}): number {
  const tierWeights: Record<string, number> = {
    CRITICAL: 1,
    HIGH: 0.75,
    MEDIUM: 0.5,
    LOW: 0.25,
  };
  const sensitivityWeights: Record<string, number> = {
    RESTRICTED: 1,
    CONFIDENTIAL: 0.75,
    INTERNAL: 0.5,
    PUBLIC: 0.25,
  };
  const tierScore = vendor.tier ? (tierWeights[vendor.tier] ?? 0.5) : 0.5;
  const sensitivityScore = vendor.dataSensitivity
    ? (sensitivityWeights[vendor.dataSensitivity] ?? 0.5)
    : 0.5;
  return (tierScore + sensitivityScore) / 2;
}

export function inherentRiskLevel(score: number): InherentRiskLevel {
  if (score >= 0.9) return "CRITICAL";
  if (score >= 0.7) return "HIGH";
  if (score >= 0.45) return "MEDIUM";
  return "LOW";
}

export function buildScoreTrendSeries(
  history: {
    id: string;
    title: string;
    submittedAt: Date | null;
    score: number | null;
  }[],
  assessments: {
    id: string;
    createdAt: Date;
    submittedAt: Date | null;
    completedAt: Date | null;
  }[],
  limit = 5,
): ScoreTrendPoint[] {
  const assessmentById = new Map(
    assessments.map((assessment) => [assessment.id, assessment]),
  );
  const points: ScoreTrendPoint[] = [];
  for (const item of history) {
    if (item.score === null) continue;
    const assessment = assessmentById.get(item.id);
    const date =
      assessment?.completedAt ??
      assessment?.submittedAt ??
      assessment?.createdAt ??
      item.submittedAt;
    if (!date) continue;
    points.push({
      id: item.id,
      title: item.title,
      score: item.score,
      date,
    });
  }
  points.sort((first, second) => {
    const difference = first.date.getTime() - second.date.getTime();
    if (difference !== 0) return difference;
    return first.id.localeCompare(second.id);
  });
  return points.slice(-limit);
}

export function isContractRenewalOverdue(
  contractRenewalDate: Date | null,
  now: Date = new Date(),
): boolean {
  if (!contractRenewalDate) return false;
  return (
    utcDayStartOf(contractRenewalDate).getTime() < utcDayStartOf(now).getTime()
  );
}

export function getNextReviewDate(
  assessments: {
    status: string;
    dueDate: Date | null;
    nextRunAt: Date | null;
    recurrence: string;
  }[],
  now: Date = new Date(),
): Date | null {
  const today = utcDayStartOf(now);
  const candidates: Date[] = [];
  for (const assessment of assessments) {
    if (
      assessment.dueDate &&
      assessment.dueDate.getTime() >= today.getTime() &&
      assessment.status !== "COMPLETED" &&
      assessment.status !== "DRAFT"
    ) {
      candidates.push(assessment.dueDate);
    }
    if (
      assessment.recurrence !== "NONE" &&
      assessment.nextRunAt &&
      utcDayStartOf(assessment.nextRunAt).getTime() >= today.getTime()
    ) {
      candidates.push(assessment.nextRunAt);
    }
  }
  if (candidates.length === 0) return null;
  return new Date(
    Math.min(...candidates.map((candidate) => candidate.getTime())),
  );
}

export function countInProgressAssessments(
  assessments: { status: string }[],
): number {
  return assessments.filter((assessment) => assessment.status === "IN_PROGRESS")
    .length;
}
