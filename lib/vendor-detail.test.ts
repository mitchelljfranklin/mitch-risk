import { describe, expect, it } from "vitest";

import {
  buildFrameworkCoverage,
  buildScoreTrendSeries,
  computeInherentRisk,
  countInProgressAssessments,
  getNextReviewDate,
  inherentRiskLevel,
} from "@/lib/vendor-detail";

describe("vendor detail helpers", () => {
  it("computes inherent risk and maps it to a level", () => {
    expect(
      computeInherentRisk({ tier: "HIGH", dataSensitivity: "CONFIDENTIAL" }),
    ).toBe(0.75);
    expect(inherentRiskLevel(0.95)).toBe("CRITICAL");
    expect(inherentRiskLevel(0.9)).toBe("CRITICAL");
    expect(inherentRiskLevel(0.89)).toBe("HIGH");
    expect(inherentRiskLevel(0.75)).toBe("HIGH");
    expect(inherentRiskLevel(0.7)).toBe("HIGH");
    expect(inherentRiskLevel(0.69)).toBe("MEDIUM");
    expect(inherentRiskLevel(0.5)).toBe("MEDIUM");
    expect(inherentRiskLevel(0.45)).toBe("MEDIUM");
    expect(inherentRiskLevel(0.44)).toBe("LOW");
    expect(inherentRiskLevel(0.25)).toBe("LOW");
  });

  it("builds an oldest-first trend series from scored history", () => {
    const assessments = [
      {
        id: "a1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        submittedAt: new Date("2026-01-02T00:00:00Z"),
        completedAt: new Date("2026-01-03T00:00:00Z"),
      },
      {
        id: "a2",
        createdAt: new Date("2026-02-01T00:00:00Z"),
        submittedAt: new Date("2026-02-02T00:00:00Z"),
        completedAt: new Date("2026-02-03T00:00:00Z"),
      },
      {
        id: "a3",
        createdAt: new Date("2026-03-01T00:00:00Z"),
        submittedAt: new Date("2026-03-02T00:00:00Z"),
        completedAt: new Date("2026-03-03T00:00:00Z"),
      },
    ];
    const profileHistory = [
      { id: "a3", title: "Third", submittedAt: null, score: 0.8 },
      { id: "a2", title: "Second", submittedAt: null, score: null },
      { id: "a1", title: "First", submittedAt: null, score: 0.6 },
    ];

    const series = buildScoreTrendSeries(profileHistory, assessments, 2);
    expect(series.map((point) => point.id)).toEqual(["a1", "a3"]);
    expect(series[1]?.date).toEqual(new Date("2026-03-03T00:00:00Z"));
  });

  it("falls back to assessment timestamps when completed dates are missing", () => {
    const series = buildScoreTrendSeries(
      [
        { id: "a1", title: "First", submittedAt: null, score: 0.5 },
        { id: "a2", title: "Second", submittedAt: null, score: 0.6 },
      ],
      [
        {
          id: "a1",
          createdAt: new Date("2026-01-01T00:00:00Z"),
          submittedAt: new Date("2026-01-02T00:00:00Z"),
          completedAt: null,
        },
        {
          id: "a2",
          createdAt: new Date("2026-02-01T00:00:00Z"),
          submittedAt: null,
          completedAt: null,
        },
      ],
    );
    expect(series.map((point) => point.id)).toEqual(["a1", "a2"]);
    expect(series[0]?.date).toEqual(new Date("2026-01-02T00:00:00Z"));
    expect(series[1]?.date).toEqual(new Date("2026-02-01T00:00:00Z"));
  });

  it("finds the next upcoming review from due dates and recurrences", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    const next = getNextReviewDate(
      [
        {
          status: "SENT",
          dueDate: new Date("2026-07-01T00:00:00Z"),
          nextRunAt: null,
          recurrence: "NONE",
        },
        {
          status: "COMPLETED",
          dueDate: new Date("2026-05-01T00:00:00Z"),
          nextRunAt: null,
          recurrence: "NONE",
        },
        {
          status: "COMPLETED",
          dueDate: null,
          nextRunAt: new Date("2026-06-15T00:00:00Z"),
          recurrence: "ANNUAL",
        },
      ],
      now,
    );
    expect(next).toEqual(new Date("2026-06-15T00:00:00Z"));
  });

  it("ignores past review dates and draft assessments and accepts a review due now", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    expect(
      getNextReviewDate(
        [
          {
            status: "SENT",
            dueDate: new Date("2026-05-31T23:59:59Z"),
            nextRunAt: null,
            recurrence: "NONE",
          },
          {
            status: "DRAFT",
            dueDate: new Date("2026-06-10T00:00:00Z"),
            nextRunAt: null,
            recurrence: "NONE",
          },
        ],
        now,
      ),
    ).toBeNull();
    expect(
      getNextReviewDate(
        [
          {
            status: "SENT",
            dueDate: new Date("2026-06-01T00:00:00Z"),
            nextRunAt: null,
            recurrence: "NONE",
          },
        ],
        now,
      ),
    ).toEqual(new Date("2026-06-01T00:00:00Z"));
  });

  it("counts only in-progress assessments", () => {
    expect(
      countInProgressAssessments([
        { status: "SENT" },
        { status: "IN_PROGRESS" },
        { status: "SUBMITTED" },
        { status: "UNDER_REVIEW" },
        { status: "COMPLETED" },
        { status: "DRAFT" },
      ]),
    ).toBe(1);
  });

  it("computes weighted framework coverage and includes frameworks without data", () => {
    const rows = buildFrameworkCoverage(
      [
        { id: "f1", name: "ISO 27001", version: "2022" },
        { id: "f2", name: "SOC 2", version: "1" },
      ],
      [
        {
          frameworkId: "f1",
          frameworkName: "ISO 27001",
          frameworkVersion: "2022",
          mappedControlCount: 4,
          domains: [
            { complianceRatio: 1, controlCount: 1 },
            { complianceRatio: 0.5, controlCount: 3 },
          ],
        },
      ],
    );

    expect(rows[0]?.ratio).toBeCloseTo(0.625, 4);
    expect(rows[1]).toEqual({
      id: "f2",
      name: "SOC 2",
      version: "1",
      ratio: null,
      mappedControlCount: 0,
    });
  });
});
