import { describe, expect, it } from "vitest";

function computeResponsibilityCompliance(statuses: string[]): {
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  notApplicable: number;
  percent: number;
} {
  const counts = {
    total: statuses.length,
    completed: 0,
    inProgress: 0,
    pending: 0,
    notApplicable: 0,
  };

  for (const status of statuses) {
    switch (status) {
      case "COMPLETED":
        counts.completed++;
        break;
      case "IN_PROGRESS":
        counts.inProgress++;
        break;
      case "PENDING":
        counts.pending++;
        break;
      case "NOT_APPLICABLE":
        counts.notApplicable++;
        break;
    }
  }

  const effectiveCompleted = counts.completed + counts.notApplicable;

  return {
    ...counts,
    percent:
      counts.total > 0
        ? Math.round((effectiveCompleted / counts.total) * 100)
        : 0,
  };
}

describe("computeResponsibilityCompliance", () => {
  it("returns zero percent for empty status list", () => {
    const result = computeResponsibilityCompliance([]);
    expect(result.total).toBe(0);
    expect(result.completed).toBe(0);
    expect(result.pending).toBe(0);
    expect(result.percent).toBe(0);
  });

  it("counts each status correctly", () => {
    const result = computeResponsibilityCompliance([
      "COMPLETED",
      "COMPLETED",
      "IN_PROGRESS",
      "PENDING",
      "PENDING",
      "PENDING",
      "NOT_APPLICABLE",
    ]);
    expect(result.total).toBe(7);
    expect(result.completed).toBe(2);
    expect(result.inProgress).toBe(1);
    expect(result.pending).toBe(3);
    expect(result.notApplicable).toBe(1);
  });

  it("counts NOT_APPLICABLE as completed for percent calculation", () => {
    const result = computeResponsibilityCompliance([
      "COMPLETED",
      "NOT_APPLICABLE",
      "PENDING",
      "PENDING",
    ]);
    expect(result.percent).toBe(50);
  });

  it("returns 100 percent when all are completed or N/A", () => {
    const result = computeResponsibilityCompliance([
      "COMPLETED",
      "COMPLETED",
      "NOT_APPLICABLE",
      "COMPLETED",
    ]);
    expect(result.percent).toBe(100);
  });

  it("returns 0 percent when all are pending", () => {
    const result = computeResponsibilityCompliance([
      "PENDING",
      "PENDING",
      "PENDING",
    ]);
    expect(result.percent).toBe(0);
  });

  it("rounds percent to nearest integer", () => {
    const result = computeResponsibilityCompliance([
      "COMPLETED",
      "PENDING",
      "PENDING",
    ]);
    expect(result.percent).toBe(33);
  });

  it("handles unknown statuses gracefully", () => {
    const result = computeResponsibilityCompliance([
      "COMPLETED",
      "UNKNOWN",
      "PENDING",
    ]);
    expect(result.completed).toBe(1);
    expect(result.pending).toBe(1);
    expect(result.total).toBe(3);
  });

  it("handles all COMPLETED", () => {
    const result = computeResponsibilityCompliance(["COMPLETED", "COMPLETED"]);
    expect(result.percent).toBe(100);
    expect(result.completed).toBe(2);
    expect(result.pending).toBe(0);
  });
});
