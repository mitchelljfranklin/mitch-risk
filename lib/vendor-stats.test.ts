import { describe, expect, it } from "vitest";

import { buildVendorListStats } from "@/lib/vendor-stats";

const NOW = new Date("2030-06-15T12:00:00.000Z");

describe("buildVendorListStats", () => {
  it("counts vendors, never-assessed vendors, and additions", () => {
    const stats = buildVendorListStats({
      totalVendors: 24,
      assessedVendors: 21,
      vendorsAddedThisQuarter: 2,
      completedSamples: [],
      now: NOW,
    });

    expect(stats.totalVendors).toBe(24);
    expect(stats.assessedVendors).toBe(21);
    expect(stats.neverAssessedVendors).toBe(3);
    expect(stats.vendorsAddedThisQuarter).toBe(2);
    expect(stats.averageScorePercent).toBeNull();
    expect(stats.averageScoreQuarterDeltaPoints).toBeNull();
  });

  it("uses each vendor's latest completed score and compares quarters", () => {
    const stats = buildVendorListStats({
      totalVendors: 3,
      assessedVendors: 3,
      vendorsAddedThisQuarter: 1,
      completedSamples: [
        {
          assessmentId: "a1",
          vendorId: "v1",
          score: 0.5,
          completedAt: new Date("2030-02-01T00:00:00Z"),
        },
        {
          assessmentId: "a2",
          vendorId: "v1",
          score: 0.9,
          completedAt: new Date("2030-04-01T00:00:00Z"),
        },
        {
          assessmentId: "a3",
          vendorId: "v2",
          score: 0.7,
          completedAt: new Date("2030-04-02T00:00:00Z"),
        },
      ],
      now: NOW,
    });

    expect(stats.averageScorePercent).toBe(80);
    expect(stats.averageScoreQuarterDeltaPoints).toBe(30);
  });

  it("ignores completed scores dated after the reference time", () => {
    const stats = buildVendorListStats({
      totalVendors: 1,
      assessedVendors: 1,
      vendorsAddedThisQuarter: 0,
      completedSamples: [
        {
          assessmentId: "future",
          vendorId: "v1",
          score: 0.9,
          completedAt: new Date("2030-07-01T00:00:00Z"),
        },
      ],
      now: NOW,
    });

    expect(stats.averageScorePercent).toBeNull();
    expect(stats.averageScoreQuarterDeltaPoints).toBeNull();
  });
});
