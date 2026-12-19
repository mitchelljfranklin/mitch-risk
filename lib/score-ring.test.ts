import { describe, expect, it } from "vitest";

import { scoreRingDashOffset } from "@/lib/score-ring";

const RADIUS = 20;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

describe("scoreRingDashOffset", () => {
  it("draws no arc for unscored values", () => {
    expect(scoreRingDashOffset(null, RADIUS)).toBe(CIRCUMFERENCE);
    expect(scoreRingDashOffset(undefined, RADIUS)).toBe(CIRCUMFERENCE);
  });

  it("maps scored values onto the circumference", () => {
    expect(scoreRingDashOffset(0, RADIUS)).toBe(CIRCUMFERENCE);
    expect(scoreRingDashOffset(0.5, RADIUS)).toBeCloseTo(CIRCUMFERENCE / 2, 5);
    expect(scoreRingDashOffset(1, RADIUS)).toBe(0);
  });

  it("clamps out-of-range scores and treats non-finite values as unscored", () => {
    expect(scoreRingDashOffset(-1, RADIUS)).toBe(CIRCUMFERENCE);
    expect(scoreRingDashOffset(2, RADIUS)).toBe(0);
    expect(scoreRingDashOffset(Number.NaN, RADIUS)).toBe(CIRCUMFERENCE);
    expect(scoreRingDashOffset(Number.POSITIVE_INFINITY, RADIUS)).toBe(
      CIRCUMFERENCE,
    );
  });
});
