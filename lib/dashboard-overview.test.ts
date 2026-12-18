import { describe, expect, it } from "vitest";

import {
  addUtcMonths,
  buildScoreDeltaNote,
  computeAverageLatestCompletedScorePercent,
  computeFindingTrend,
  computeLatestCompletedScoreTrend,
  computeQuarterAverageDeltaPoints,
  lastTwelveUtcMonthStarts,
  monthKeyUtc,
  resolveAssessmentActivityAt,
  resolveDaysUntil,
  startOfUtcDay,
  startOfUtcMonth,
  startOfUtcQuarter,
  subtractUtcMonthsClamped,
  type CompletedScoreSample,
  type FindingTrendSample,
} from "@/lib/dashboard-overview";
import { type FindingStatus } from "../prisma/generated/prisma/client";

function utcDate(value: string): Date {
  return new Date(value);
}

function sample(
  vendorId: string,
  score: number,
  completedAt: string,
  assessmentId = `${vendorId}-${completedAt}`,
): CompletedScoreSample {
  return {
    assessmentId,
    vendorId,
    score,
    completedAt: utcDate(completedAt),
  };
}

function findingSample(
  createdAt: string,
  resolvedAt: string | null,
  status: FindingStatus = resolvedAt ? "REMEDIATED" : "OPEN",
): FindingTrendSample {
  return {
    status,
    createdAt: utcDate(createdAt),
    resolvedAt: resolvedAt ? utcDate(resolvedAt) : null,
  };
}

describe("dashboard overview date helpers", () => {
  it("normalises UTC month, day, and quarter boundaries", () => {
    const timestamp = utcDate("2030-11-30T23:45:00.000Z");

    expect(startOfUtcMonth(timestamp)).toEqual(
      utcDate("2030-11-01T00:00:00.000Z"),
    );
    expect(startOfUtcDay(timestamp)).toEqual(
      utcDate("2030-11-30T00:00:00.000Z"),
    );
    expect(startOfUtcQuarter(timestamp)).toEqual(
      utcDate("2030-10-01T00:00:00.000Z"),
    );
    expect(monthKeyUtc(timestamp)).toBe("2030-11");
  });

  it("moves month starts across year boundaries", () => {
    expect(addUtcMonths(utcDate("2030-01-01T00:00:00.000Z"), -1)).toEqual(
      utcDate("2029-12-01T00:00:00.000Z"),
    );
    expect(addUtcMonths(utcDate("2030-12-01T00:00:00.000Z"), 1)).toEqual(
      utcDate("2031-01-01T00:00:00.000Z"),
    );
  });

  it("clamps month subtraction on leap days and short months", () => {
    expect(
      subtractUtcMonthsClamped(utcDate("2028-02-29T12:34:56.789Z"), 12),
    ).toEqual(utcDate("2027-02-28T12:34:56.789Z"));
    expect(
      subtractUtcMonthsClamped(utcDate("2028-03-31T08:00:00.000Z"), 1),
    ).toEqual(utcDate("2028-02-29T08:00:00.000Z"));
    expect(
      subtractUtcMonthsClamped(utcDate("2027-03-31T08:00:00.000Z"), 1),
    ).toEqual(utcDate("2027-02-28T08:00:00.000Z"));
    expect(
      subtractUtcMonthsClamped(utcDate("2026-08-31T12:00:00.000Z"), 6),
    ).toEqual(utcDate("2026-02-28T12:00:00.000Z"));
  });

  it("returns twelve trailing month starts ending with the current month", () => {
    const monthStarts = lastTwelveUtcMonthStarts(
      utcDate("2026-02-10T12:00:00.000Z"),
    );

    expect(monthStarts.map(monthKeyUtc)).toEqual([
      "2025-03",
      "2025-04",
      "2025-05",
      "2025-06",
      "2025-07",
      "2025-08",
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
  });
});

describe("computeAverageLatestCompletedScorePercent", () => {
  it("uses only each vendor's latest completed score", () => {
    const result = computeAverageLatestCompletedScorePercent([
      sample("vendor-a", 0.5, "2030-01-10T10:00:00.000Z"),
      sample("vendor-a", 0.8, "2030-05-20T10:00:00.000Z"),
      sample("vendor-b", 0.6, "2030-02-15T10:00:00.000Z"),
    ]);

    expect(result).toBe(70);
  });

  it("rounds the average percentage and returns null without samples", () => {
    expect(
      computeAverageLatestCompletedScorePercent([
        sample("vendor-a", 0.6667, "2030-01-10T10:00:00.000Z"),
      ]),
    ).toBe(67);
    expect(computeAverageLatestCompletedScorePercent([])).toBeNull();
  });

  it("breaks equal completed timestamps deterministically by assessment id", () => {
    const olderId = sample(
      "vendor-a",
      0.4,
      "2030-01-10T10:00:00.000Z",
      "assessment-a",
    );
    const newerId = sample(
      "vendor-a",
      0.8,
      "2030-01-10T10:00:00.000Z",
      "assessment-b",
    );

    expect(computeAverageLatestCompletedScorePercent([olderId, newerId])).toBe(
      80,
    );
    expect(computeAverageLatestCompletedScorePercent([newerId, olderId])).toBe(
      80,
    );
  });
});

describe("computeLatestCompletedScoreTrend", () => {
  const monthStarts = [
    utcDate("2030-02-01T00:00:00.000Z"),
    utcDate("2030-03-01T00:00:00.000Z"),
    utcDate("2030-04-01T00:00:00.000Z"),
  ];

  it("carries each vendor's latest completed score forward month by month", () => {
    const trend = computeLatestCompletedScoreTrend(
      [
        sample("vendor-a", 0.4, "2030-01-15T10:00:00.000Z"),
        sample("vendor-b", 0.6, "2030-02-10T10:00:00.000Z"),
        sample("vendor-a", 0.8, "2030-03-05T10:00:00.000Z"),
        sample("vendor-c", 0.9, "2030-04-02T10:00:00.000Z"),
      ],
      monthStarts,
    );

    expect(trend).toEqual([
      { month: "2030-02", averageScore: 50 },
      { month: "2030-03", averageScore: 70 },
      { month: "2030-04", averageScore: 77 },
    ]);
  });

  it("returns null points for months with no completed scores", () => {
    const trend = computeLatestCompletedScoreTrend(
      [sample("vendor-a", 0.8, "2030-04-01T00:00:00.000Z")],
      monthStarts,
    );

    expect(trend).toEqual([
      { month: "2030-02", averageScore: null },
      { month: "2030-03", averageScore: null },
      { month: "2030-04", averageScore: 80 },
    ]);
  });
});

describe("computeQuarterAverageDeltaPoints", () => {
  it("compares latest-per-vendor averages at now and the previous quarter end", () => {
    const delta = computeQuarterAverageDeltaPoints(
      [
        sample("vendor-old", 0.4, "2029-12-31T23:59:59.000Z"),
        sample("vendor-a", 0.5, "2030-01-01T00:00:00.000Z"),
        sample("vendor-b", 0.7, "2030-03-31T23:59:59.000Z"),
        sample("vendor-a", 0.9, "2030-04-01T00:00:00.000Z"),
        sample("vendor-a", 0.7, "2030-05-01T00:00:00.000Z"),
        sample("vendor-c", 0.8, "2030-05-10T00:00:00.000Z"),
        sample("vendor-a", 1.0, "2030-05-20T00:00:00.000Z"),
      ],
      utcDate("2030-05-15T12:00:00.000Z"),
    );

    expect(delta).toBe(12);
  });

  it("returns null without score history at or before now or before the current quarter", () => {
    const now = utcDate("2030-05-15T12:00:00.000Z");

    expect(
      computeQuarterAverageDeltaPoints(
        [sample("vendor-a", 0.8, "2030-04-20T10:00:00.000Z")],
        now,
      ),
    ).toBeNull();
    expect(
      computeQuarterAverageDeltaPoints(
        [sample("vendor-a", 0.8, "2030-05-20T10:00:00.000Z")],
        now,
      ),
    ).toBeNull();
    expect(computeQuarterAverageDeltaPoints([], now)).toBeNull();
  });

  it("reports zero change when only pre-quarter scores exist", () => {
    const delta = computeQuarterAverageDeltaPoints(
      [sample("vendor-a", 0.8, "2030-02-20T10:00:00.000Z")],
      utcDate("2030-05-15T12:00:00.000Z"),
    );

    expect(delta).toBe(0);
  });
});

describe("buildScoreDeltaNote", () => {
  const labels = {
    noPriorQuarter: "No prior quarter",
    noChange: "No change vs last quarter",
    scoreDelta: (delta: string) => `${delta} pts vs last quarter`,
  };

  it("formats missing, zero, positive, and negative deltas", () => {
    expect(buildScoreDeltaNote(null, labels)).toBe("No prior quarter");
    expect(buildScoreDeltaNote(0, labels)).toBe("No change vs last quarter");
    expect(buildScoreDeltaNote(4, labels)).toBe("+4 pts vs last quarter");
    expect(buildScoreDeltaNote(-3, labels)).toBe("-3 pts vs last quarter");
  });
});

describe("resolveDaysUntil", () => {
  const now = utcDate("2030-06-15T12:00:00.000Z");

  it("keeps date-only values on their calendar day", () => {
    expect(resolveDaysUntil(utcDate("2030-06-15T00:00:00.000Z"), now)).toBe(0);
    expect(resolveDaysUntil(utcDate("2030-06-16T00:00:00.000Z"), now)).toBe(1);
    expect(resolveDaysUntil(utcDate("2030-06-14T00:00:00.000Z"), now)).toBe(-1);
  });

  it("marks a timestamp earlier today as overdue", () => {
    expect(resolveDaysUntil(utcDate("2030-06-15T11:00:00.000Z"), now)).toBe(-1);
    expect(resolveDaysUntil(utcDate("2030-06-14T23:00:00.000Z"), now)).toBe(-1);
  });

  it("keeps future timestamps positive and exact-now at zero", () => {
    expect(resolveDaysUntil(now, now)).toBe(0);
    expect(resolveDaysUntil(utcDate("2030-06-15T13:00:00.000Z"), now)).toBe(1);
    expect(resolveDaysUntil(utcDate("2030-06-20T12:00:00.000Z"), now)).toBe(5);
  });
});

describe("computeFindingTrend", () => {
  const monthStarts = [
    utcDate("2030-01-01T00:00:00.000Z"),
    utcDate("2030-02-01T00:00:00.000Z"),
    utcDate("2030-03-01T00:00:00.000Z"),
  ];

  it("counts created and resolved findings in their calendar months", () => {
    const trend = computeFindingTrend(
      [
        findingSample("2029-12-20T10:00:00.000Z", "2030-01-03T10:00:00.000Z"),
        findingSample(
          "2030-01-05T10:00:00.000Z",
          "2030-02-02T10:00:00.000Z",
          "RISK_ACCEPTED",
        ),
        findingSample("2030-01-20T10:00:00.000Z", "2030-01-25T10:00:00.000Z"),
        findingSample("2030-02-10T10:00:00.000Z", null),
        findingSample("2030-02-15T10:00:00.000Z", "2030-03-01T10:00:00.000Z"),
        findingSample("2030-03-03T10:00:00.000Z", null),
        findingSample("2030-03-10T10:00:00.000Z", "2030-04-02T10:00:00.000Z"),
      ],
      monthStarts,
    );

    expect(trend).toEqual([
      { month: "2030-01", newCount: 2, resolvedCount: 2 },
      { month: "2030-02", newCount: 2, resolvedCount: 1 },
      { month: "2030-03", newCount: 2, resolvedCount: 1 },
    ]);
  });

  it("does not count an open finding with a stale resolved timestamp", () => {
    const trend = computeFindingTrend(
      [
        findingSample(
          "2030-01-10T10:00:00.000Z",
          "2030-01-15T10:00:00.000Z",
          "OPEN",
        ),
      ],
      monthStarts,
    );

    expect(trend).toEqual([
      { month: "2030-01", newCount: 1, resolvedCount: 0 },
      { month: "2030-02", newCount: 0, resolvedCount: 0 },
      { month: "2030-03", newCount: 0, resolvedCount: 0 },
    ]);
  });

  it("returns zeroed months when there are no findings", () => {
    expect(computeFindingTrend([], monthStarts)).toEqual([
      { month: "2030-01", newCount: 0, resolvedCount: 0 },
      { month: "2030-02", newCount: 0, resolvedCount: 0 },
      { month: "2030-03", newCount: 0, resolvedCount: 0 },
    ]);
  });
});

describe("resolveAssessmentActivityAt", () => {
  const createdAt = utcDate("2030-01-01T10:00:00.000Z");

  it("returns the latest assessment activity timestamp", () => {
    expect(
      resolveAssessmentActivityAt({
        createdAt,
        updatedAt: utcDate("2030-01-05T10:00:00.000Z"),
        sentAt: utcDate("2030-01-02T10:00:00.000Z"),
        submittedAt: utcDate("2030-01-10T10:00:00.000Z"),
        completedAt: utcDate("2030-01-12T10:00:00.000Z"),
      }),
    ).toEqual(utcDate("2030-01-12T10:00:00.000Z"));
  });

  it("falls back to creation time when other timestamps are absent", () => {
    expect(
      resolveAssessmentActivityAt({
        createdAt,
        updatedAt: createdAt,
        sentAt: null,
        submittedAt: null,
        completedAt: null,
      }),
    ).toEqual(createdAt);
  });
});
