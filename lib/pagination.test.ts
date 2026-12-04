import { describe, expect, it } from "vitest";

import { normalisePage, normalisePageSize } from "@/lib/pagination";

describe("normalisePage", () => {
  it("defaults invalid and non-positive pages to the first page", () => {
    expect(normalisePage(undefined)).toBe(1);
    expect(normalisePage(-20)).toBe(1);
    expect(normalisePage(0)).toBe(1);
    expect(normalisePage(Number.NaN)).toBe(1);
  });

  it("keeps positive integers and truncates fractions", () => {
    expect(normalisePage(2)).toBe(2);
    expect(normalisePage(2.9)).toBe(2);
  });
});

describe("normalisePageSize", () => {
  it("uses the fallback for invalid and non-positive sizes", () => {
    expect(normalisePageSize(undefined, 25, 100)).toBe(25);
    expect(normalisePageSize(-1, 25, 100)).toBe(25);
    expect(normalisePageSize(0, 25, 100)).toBe(25);
    expect(normalisePageSize(Number.NaN, 25, 100)).toBe(25);
  });

  it("caps oversized sizes", () => {
    expect(normalisePageSize(500, 25, 100)).toBe(100);
    expect(normalisePageSize(30, 25, 100)).toBe(30);
  });
});
