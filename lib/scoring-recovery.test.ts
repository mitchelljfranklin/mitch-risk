import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getScoringRescorePending: vi.fn(),
  getScoringSettingsUncached: vi.fn(),
  rescoreScoredAssessments: vi.fn(),
  completeScoringRescore: vi.fn(),
}));

vi.mock("@/lib/settings", () => ({
  getScoringRescorePending: mocks.getScoringRescorePending,
  getScoringSettingsUncached: mocks.getScoringSettingsUncached,
  completeScoringRescore: mocks.completeScoringRescore,
}));

vi.mock("@/lib/db/scoring", () => ({
  rescoreScoredAssessments: mocks.rescoreScoredAssessments,
}));

import { retryPendingScoringRescore } from "@/lib/scoring-recovery";

const RISK_WEIGHTS = { CRITICAL: 10, HIGH: 2, MEDIUM: 3, LOW: 10 };

function rescoreOutcome(scoredCount: number, completed = true) {
  return {
    scoredCount,
    eligibleCount: completed ? scoredCount : scoredCount + 1,
    completed,
  };
}

describe("retryPendingScoringRescore", () => {
  beforeEach(() => {
    mocks.getScoringRescorePending.mockReset();
    mocks.getScoringSettingsUncached.mockReset();
    mocks.rescoreScoredAssessments.mockReset();
    mocks.completeScoringRescore.mockReset();
    mocks.completeScoringRescore.mockResolvedValue(undefined);
  });

  it("returns idle without reading settings or rescoring when nothing is pending", async () => {
    mocks.getScoringRescorePending.mockResolvedValue(false);

    await expect(retryPendingScoringRescore()).resolves.toEqual({
      status: "idle",
    });
    expect(mocks.getScoringSettingsUncached).not.toHaveBeenCalled();
    expect(mocks.rescoreScoredAssessments).not.toHaveBeenCalled();
    expect(mocks.completeScoringRescore).not.toHaveBeenCalled();
  });

  it("rescores with the current weights and clears pending on success", async () => {
    mocks.getScoringRescorePending
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    mocks.getScoringSettingsUncached.mockResolvedValue({
      riskWeights: RISK_WEIGHTS,
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    mocks.rescoreScoredAssessments.mockResolvedValue(rescoreOutcome(3));

    await expect(retryPendingScoringRescore()).resolves.toEqual({
      status: "retried",
      rescoredAssessments: 3,
      pending: false,
    });
    expect(mocks.rescoreScoredAssessments).toHaveBeenCalledWith(RISK_WEIGHTS);
    expect(mocks.completeScoringRescore).toHaveBeenCalledWith(
      RISK_WEIGHTS,
      true,
    );
  });

  it("returns aborted without clearing pending when the guard stops scoring", async () => {
    mocks.getScoringRescorePending.mockResolvedValue(true);
    mocks.getScoringSettingsUncached.mockResolvedValue({
      riskWeights: RISK_WEIGHTS,
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    mocks.rescoreScoredAssessments.mockImplementationOnce(
      async (
        _weights: unknown,
        options?: { shouldContinue?: () => boolean },
      ) => {
        expect(options?.shouldContinue?.()).toBe(false);
        return rescoreOutcome(0, false);
      },
    );

    await expect(
      retryPendingScoringRescore({ shouldContinue: () => false }),
    ).resolves.toEqual({ status: "aborted" });
    expect(mocks.completeScoringRescore).not.toHaveBeenCalled();
  });

  it("reports pending when a stale retry leaves newer weights unscored", async () => {
    mocks.getScoringRescorePending
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    mocks.getScoringSettingsUncached.mockResolvedValue({
      riskWeights: RISK_WEIGHTS,
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    mocks.rescoreScoredAssessments.mockResolvedValue(rescoreOutcome(0, false));

    await expect(retryPendingScoringRescore()).resolves.toEqual({
      status: "retried",
      rescoredAssessments: 0,
      pending: true,
    });
    expect(mocks.completeScoringRescore).toHaveBeenCalledWith(
      RISK_WEIGHTS,
      false,
    );
  });

  it("forwards scoped assessment ids and keeps pending for a partial rescore", async () => {
    mocks.getScoringRescorePending
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    mocks.getScoringSettingsUncached.mockResolvedValue({
      riskWeights: RISK_WEIGHTS,
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    mocks.rescoreScoredAssessments.mockResolvedValue(rescoreOutcome(1, false));

    await expect(
      retryPendingScoringRescore({ assessmentIds: ["assessment-1"] }),
    ).resolves.toEqual({
      status: "retried",
      rescoredAssessments: 1,
      pending: true,
    });
    expect(mocks.rescoreScoredAssessments).toHaveBeenCalledWith(RISK_WEIGHTS, {
      assessmentIds: ["assessment-1"],
    });
    expect(mocks.completeScoringRescore).toHaveBeenCalledWith(
      RISK_WEIGHTS,
      false,
    );
  });

  it("keeps pending and rethrows when rescoring fails", async () => {
    mocks.getScoringRescorePending.mockResolvedValue(true);
    mocks.getScoringSettingsUncached.mockResolvedValue({
      riskWeights: RISK_WEIGHTS,
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    mocks.rescoreScoredAssessments.mockRejectedValue(new Error("db down"));
    mocks.completeScoringRescore.mockResolvedValueOnce(undefined);

    await expect(retryPendingScoringRescore()).rejects.toThrow("db down");
    expect(mocks.completeScoringRescore).toHaveBeenCalledWith(
      RISK_WEIGHTS,
      false,
    );
  });

  it("preserves the original error even if failure bookkeeping rejects", async () => {
    mocks.getScoringRescorePending.mockResolvedValue(true);
    mocks.getScoringSettingsUncached.mockResolvedValue({
      riskWeights: RISK_WEIGHTS,
      ragThresholds: { amber: 0.6, green: 0.85 },
    });
    mocks.rescoreScoredAssessments.mockRejectedValue(new Error("db down"));
    mocks.completeScoringRescore.mockRejectedValue(
      new Error("bookkeeping failed"),
    );

    await expect(retryPendingScoringRescore()).rejects.toThrow("db down");
  });

  it("leaves pending untouched when reading current settings fails", async () => {
    mocks.getScoringRescorePending.mockResolvedValue(true);
    mocks.getScoringSettingsUncached.mockRejectedValue(
      new Error("settings unavailable"),
    );

    await expect(retryPendingScoringRescore()).rejects.toThrow(
      "settings unavailable",
    );
    expect(mocks.rescoreScoredAssessments).not.toHaveBeenCalled();
    expect(mocks.completeScoringRescore).not.toHaveBeenCalled();
  });
});
