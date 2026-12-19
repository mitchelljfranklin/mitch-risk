import { describe, expect, it } from "vitest";

import {
  LIST_PAGE_SIZES,
  clampPageToTotal,
  normalisePage,
  normalisePageSize,
  resolveListPageSize,
  serialiseListPageSize,
} from "@/lib/pagination";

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

  it("caps oversized pages", () => {
    expect(normalisePage(1e308)).toBe(10_000);
    expect(normalisePage(50_000)).toBe(10_000);
  });
});

describe("clampPageToTotal", () => {
  it("clamps an out-of-range page to the last page", () => {
    expect(clampPageToTotal(9, 10, 25)).toBe(3);
    expect(clampPageToTotal(2, 10, 25)).toBe(2);
    expect(clampPageToTotal(5, 10, 0)).toBe(1);
    expect(clampPageToTotal(Number.NaN, 10, 25)).toBe(1);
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

describe("resolveListPageSize", () => {
  it("defaults to 10 for missing, invalid and unsupported values", () => {
    expect(resolveListPageSize(undefined)).toBe(10);
    expect(resolveListPageSize("")).toBe(10);
    expect(resolveListPageSize("37")).toBe(10);
    expect(resolveListPageSize("abc")).toBe(10);
    expect(resolveListPageSize("25.9")).toBe(10);
    expect(resolveListPageSize("25abc")).toBe(10);
    expect(resolveListPageSize(0)).toBe(10);
  });

  it("accepts every supported page size as a string or number", () => {
    for (const size of LIST_PAGE_SIZES) {
      expect(resolveListPageSize(String(size))).toBe(size);
      expect(resolveListPageSize(size)).toBe(size);
    }
  });
});

describe("serialiseListPageSize", () => {
  it("omits the default and stringifies other sizes", () => {
    expect(serialiseListPageSize(10)).toBeUndefined();
    expect(serialiseListPageSize(25)).toBe("25");
    expect(serialiseListPageSize(100)).toBe("100");
  });
});
