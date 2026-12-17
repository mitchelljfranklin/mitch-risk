import { describe, expect, it } from "vitest";

import { summarizeAttention } from "@/lib/attention";

describe("summarizeAttention", () => {
  it("sums open items and counts only active areas", () => {
    expect(
      summarizeAttention({
        unreviewed: 2,
        overdueAssessments: 3,
        belowThreshold: 1,
        reassessments: 0,
        clarifications: 2,
        failedEmails: 0,
      }),
    ).toEqual({ totalItems: 8, areas: 4 });
  });

  it("returns zero when nothing needs attention", () => {
    expect(
      summarizeAttention({
        unreviewed: 0,
        overdueAssessments: 0,
        belowThreshold: 0,
        reassessments: 0,
        clarifications: 0,
        failedEmails: 0,
      }),
    ).toEqual({ totalItems: 0, areas: 0 });
  });
});
