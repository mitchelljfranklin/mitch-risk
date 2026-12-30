import { rescoreScoredAssessments } from "@/lib/db/scoring";
import {
  completeScoringRescore,
  getScoringRescorePending,
  getScoringSettingsUncached,
} from "@/lib/settings";

export type PendingScoringRescoreRetryResult =
  | { status: "idle" }
  | { status: "aborted" }
  | { status: "retried"; rescoredAssessments: number; pending: boolean };

export async function retryPendingScoringRescore(
  options: {
    assessmentIds?: readonly string[];
    shouldContinue?: () => boolean;
  } = {},
): Promise<PendingScoringRescoreRetryResult> {
  const pending = await getScoringRescorePending();
  if (!pending) {
    return { status: "idle" };
  }
  const { riskWeights } = await getScoringSettingsUncached();
  let aborted = false;
  const rescoreOptions: {
    assessmentIds?: readonly string[];
    shouldContinue?: () => boolean;
  } = {};
  if (options.assessmentIds !== undefined) {
    rescoreOptions.assessmentIds = options.assessmentIds;
  }
  if (options.shouldContinue) {
    const shouldContinue = options.shouldContinue;
    rescoreOptions.shouldContinue = () => {
      if (shouldContinue()) {
        return true;
      }
      aborted = true;
      return false;
    };
  }
  try {
    const result =
      Object.keys(rescoreOptions).length > 0
        ? await rescoreScoredAssessments(riskWeights, rescoreOptions)
        : await rescoreScoredAssessments(riskWeights);
    if (aborted) {
      return { status: "aborted" };
    }
    await completeScoringRescore(riskWeights, result.completed === true);
    const stillPending = await getScoringRescorePending();
    return {
      status: "retried",
      rescoredAssessments: result.scoredCount,
      pending: stillPending,
    };
  } catch (error: unknown) {
    await completeScoringRescore(riskWeights, false).catch(() => undefined);
    throw error;
  }
}
