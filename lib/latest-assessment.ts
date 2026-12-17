export type LatestAssessmentCandidate = {
  id: string;
  createdAt: Date;
  submittedAt?: Date | null;
  completedAt?: Date | null;
};

export function assessmentTimestamp(
  assessment: LatestAssessmentCandidate,
): number {
  return (
    assessment.submittedAt ??
    assessment.completedAt ??
    assessment.createdAt
  ).getTime();
}

export function compareAssessmentsByLatest(
  first: LatestAssessmentCandidate,
  second: LatestAssessmentCandidate,
): number {
  const timeDifference =
    assessmentTimestamp(second) - assessmentTimestamp(first);
  if (timeDifference !== 0) return timeDifference;
  if (first.id === second.id) return 0;
  return first.id < second.id ? 1 : -1;
}

export function selectLatestAssessmentPerVendor<
  Assessment extends LatestAssessmentCandidate & { vendorId: string },
>(assessments: readonly Assessment[]): Assessment[] {
  const latestByVendor = new Map<string, Assessment>();
  for (const assessment of assessments) {
    const existing = latestByVendor.get(assessment.vendorId);
    if (!existing || compareAssessmentsByLatest(assessment, existing) < 0) {
      latestByVendor.set(assessment.vendorId, assessment);
    }
  }
  return [...latestByVendor.values()];
}
