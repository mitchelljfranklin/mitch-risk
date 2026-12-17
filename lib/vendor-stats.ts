import {
  computeAverageLatestCompletedScorePercent,
  computeQuarterAverageDeltaPoints,
  type CompletedScoreSample,
} from "@/lib/dashboard-overview";

export type VendorListStats = {
  totalVendors: number;
  assessedVendors: number;
  neverAssessedVendors: number;
  vendorsAddedThisQuarter: number;
  averageScorePercent: number | null;
  averageScoreQuarterDeltaPoints: number | null;
};

export function buildVendorListStats(input: {
  totalVendors: number;
  assessedVendors: number;
  vendorsAddedThisQuarter: number;
  completedSamples: CompletedScoreSample[];
  now: Date;
}): VendorListStats {
  const samples = input.completedSamples.filter(
    (sample) => sample.completedAt.getTime() <= input.now.getTime(),
  );
  return {
    totalVendors: input.totalVendors,
    assessedVendors: input.assessedVendors,
    neverAssessedVendors: Math.max(
      0,
      input.totalVendors - input.assessedVendors,
    ),
    vendorsAddedThisQuarter: input.vendorsAddedThisQuarter,
    averageScorePercent: computeAverageLatestCompletedScorePercent(samples),
    averageScoreQuarterDeltaPoints: computeQuarterAverageDeltaPoints(
      samples,
      input.now,
    ),
  };
}
