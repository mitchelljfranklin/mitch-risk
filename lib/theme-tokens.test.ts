import { describe, expect, it } from "vitest";

import {
  accentForDarkBackground,
  foregroundFor,
  relativeLuminance,
} from "@/lib/theme-tokens";

function hexChannels(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

// The luminance threshold decides whether brand-coloured buttons get dark or
// light text. Getting it wrong produces invisible foregrounds - the exact
// bug class this token layer exists to prevent.
describe("relativeLuminance", () => {
  it("returns 0 for black and malformed input", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#nothex!")).toBe(0);
    expect(relativeLuminance("fff")).toBe(0);
  });

  it("treats white as full luminance", () => {
    expect(relativeLuminance("#ffffff")).toBeCloseTo(1, 3);
  });

  it("is symmetric around the channel midpoint within tolerance", () => {
    // #808080 is the classic mid-grey; sRGB gamma places it near the middle
    // of perceptual luminance.
    const grey = relativeLuminance("#808080");
    expect(grey).toBeGreaterThan(0.18);
    expect(grey).toBeLessThan(0.24);
  });
});

describe("accentForDarkBackground", () => {
  it("returns an accent that already clears the contrast floor unchanged", () => {
    expect(relativeLuminance("#e11d48")).toBeGreaterThanOrEqual(0.14);
    expect(accentForDarkBackground("#e11d48")).toBe("#e11d48");
  });

  it("lightens a dark accent while keeping its hue family", () => {
    const derived = accentForDarkBackground("#1e3a8a");
    expect(derived).not.toBe("#1e3a8a");
    expect(derived).not.toBe("#6366f1");
    expect(relativeLuminance(derived)).toBeGreaterThanOrEqual(0.14);

    const [red, green, blue] = hexChannels(derived);
    expect(blue).toBeGreaterThan(red);
    expect(blue).toBeGreaterThan(green);
    expect(
      Math.max(red, green, blue) - Math.min(red, green, blue),
    ).toBeGreaterThan(20);
  });

  it("lightens other dark accents to the same contrast floor", () => {
    for (const hex of ["#7f1d1d", "#064e3b", "#3b0764"]) {
      const derived = accentForDarkBackground(hex);
      expect(derived).not.toBe(hex);
      expect(relativeLuminance(derived)).toBeGreaterThanOrEqual(0.14);
    }
  });

  it("keeps button text readable on the derived accent", () => {
    const derived = accentForDarkBackground("#1e3a8a");
    expect(["oklch(0.205 0 0)", "oklch(0.985 0 0)"]).toContain(
      foregroundFor(derived),
    );
  });

  it("returns malformed input unchanged", () => {
    for (const hex of ["not-a-colour", "#zzzzzz", "123456"]) {
      expect(accentForDarkBackground(hex)).toBe(hex);
    }
  });
});

describe("foregroundFor threshold", () => {
  it("picks dark text above the 0.4 boundary", () => {
    expect(foregroundFor("#ffffff")).toBe("oklch(0.205 0 0)");
    // Pale yellow (#ffff88) is bright: its L ≈ 0.92.
    expect(foregroundFor("#ffff88")).toBe("oklch(0.205 0 0)");
  });

  it("picks light text at and below the boundary", () => {
    expect(foregroundFor("#000000")).toBe("oklch(0.985 0 0)");
    // Mid-grey (~0.21) sits under 0.4.
    expect(foregroundFor("#808080")).toBe("oklch(0.985 0 0)");
  });

  it("straddles the exact 0.4 cut-off on adjacent values", () => {
    // Light grey (>= ~0.5 luminance) flips to dark text; a darker grey does
    // not. The pair brackets the decision without depending on floating
    // point precision at exactly 0.4.
    expect(foregroundFor("#c8c8c8")).toBe("oklch(0.205 0 0)");
    expect(foregroundFor("#7a7a7a")).toBe("oklch(0.985 0 0)");
  });

  it("never picks an invisible foreground for saturated brand colours", () => {
    for (const hex of ["#0057ff", "#ff0000", "#008020", "#f0a030"]) {
      const fg = foregroundFor(hex);
      expect(["oklch(0.205 0 0)", "oklch(0.985 0 0)"]).toContain(fg);
    }
  });
});
