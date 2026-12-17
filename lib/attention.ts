export type AttentionCounts = {
  unreviewed: number;
  overdueAssessments: number;
  belowThreshold: number;
  reassessments: number;
  clarifications: number;
  failedEmails: number;
};

export type AttentionSummary = {
  totalItems: number;
  areas: number;
};

export function summarizeAttention(counts: AttentionCounts): AttentionSummary {
  const values = [
    counts.unreviewed,
    counts.overdueAssessments,
    counts.belowThreshold,
    counts.reassessments,
    counts.clarifications,
    counts.failedEmails,
  ].filter((value) => value > 0);
  return {
    totalItems: values.reduce((sum, value) => sum + value, 0),
    areas: values.length,
  };
}
