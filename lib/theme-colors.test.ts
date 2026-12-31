import { describe, expect, it } from "vitest";

import {
  accentContrastInfo,
  accentForDarkBackground,
  contrastRatio,
  DARK_TINT_SURFACE,
  fillContrastInfo,
  foregroundFor,
  LIGHT_TINT_SURFACE,
  relativeLuminance,
  textColorForTint,
} from "@/lib/theme-colors";

function hexChannels(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function tintOver(foregroundHex: string, backgroundHex: string): string {
  const foreground = hexChannels(foregroundHex);
  const background = hexChannels(backgroundHex);
  const blended = foreground.map((channel, index) =>
    Math.round(channel * 0.1 + background[index] * 0.9),
  );
  return `#${blended
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}

// Pick button text in the higher-contrast foreground candidate so brand colours
// never end up with an unreadable label.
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

describe("foregroundFor", () => {
  it("picks the candidate with the higher WCAG contrast ratio", () => {
    // #808080: the dark candidate has the higher contrast ratio, so it wins
    // even on a mid-grey where the light candidate is visibly weaker.
    expect(foregroundFor("#808080")).toBe("oklch(0.205 0 0)");
    expect(foregroundFor("#7a7a7a")).toBe("oklch(0.205 0 0)");
    expect(foregroundFor("#777777")).toBe("oklch(0.985 0 0)");
  });

  it("picks dark text on light backgrounds and light text on dark ones", () => {
    expect(foregroundFor("#ffffff")).toBe("oklch(0.205 0 0)");
    // Pale yellow (#ffff88) is bright: its L ≈ 0.92.
    expect(foregroundFor("#ffff88")).toBe("oklch(0.205 0 0)");
    expect(foregroundFor("#c8c8c8")).toBe("oklch(0.205 0 0)");
    expect(foregroundFor("#000000")).toBe("oklch(0.985 0 0)");
  });

  it("never picks an invisible foreground for saturated brand colours", () => {
    for (const hex of ["#0057ff", "#ff0000", "#008020", "#f0a030"]) {
      const fg = foregroundFor(hex);
      expect(["oklch(0.205 0 0)", "oklch(0.985 0 0)"]).toContain(fg);
    }
  });
});

describe("contrastRatio", () => {
  it("computes the WCAG contrast ratio", () => {
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 0);
    expect(contrastRatio("#ffffff", "#4f46e5")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#ffffff", "#5b5fe8")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#92400e", "#fef5e9")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("textColorForTint", () => {
  it("darkens a light brand until it clears AA on its worst-case light tint", () => {
    const adjusted = textColorForTint("#0ea5e9", "#f1f5f9", "darken");
    expect(adjusted).not.toBe("#0ea5e9");
    expect(relativeLuminance(adjusted)).toBeLessThan(
      relativeLuminance("#0ea5e9"),
    );
    expect(
      contrastRatio(adjusted, tintOver("#0ea5e9", "#f1f5f9")),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("lightens a dark brand until it clears AA on its worst-case dark tint", () => {
    const darkAccent = accentForDarkBackground("#4f46e5");
    const adjusted = textColorForTint(darkAccent, "#1c1c21", "lighten");
    expect(relativeLuminance(adjusted)).toBeGreaterThan(
      relativeLuminance(darkAccent),
    );
    expect(
      contrastRatio(adjusted, tintOver(darkAccent, "#1c1c21")),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("clears AA for saturated colours whose darker candidate is gamut-clipped", () => {
    const adjusted = textColorForTint("#d2000f", "#f1f5f9", "darken");
    expect(
      contrastRatio(adjusted, tintOver("#d2000f", "#f1f5f9")),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

describe("fillContrastInfo", () => {
  it("reports the higher-contrast foreground and AA status", () => {
    for (const hex of ["#ffffff", "#000000", "#4f46e5", "#808080"]) {
      const info = fillContrastInfo(hex);
      expect(info.foreground).toBe(foregroundFor(hex));
      expect(info.ratio).toBeGreaterThanOrEqual(1);
      expect(info.passesAA).toBe(info.ratio >= 4.5);
    }
    expect(fillContrastInfo("#ffffff").passesAA).toBe(true);
    expect(fillContrastInfo("#000000").passesAA).toBe(true);
  });

  it("flags mid-greys that miss AA and malformed input", () => {
    const grey = fillContrastInfo("#777777");
    expect(grey.passesAA).toBe(false);
    expect(grey.ratio).toBeLessThan(4.5);

    const invalid = fillContrastInfo("not-a-colour");
    expect(invalid).toEqual({
      foreground: "oklch(0.985 0 0)",
      ratio: 1,
      passesAA: false,
    });
  });
});

describe("accentContrastInfo", () => {
  it("reports a passing accent text contrast against its tint", () => {
    const light = accentContrastInfo("#0ea5e9", LIGHT_TINT_SURFACE, "darken");
    expect(light.ratio).toBeGreaterThanOrEqual(4.5);
    expect(light.passesAA).toBe(true);

    const darkAccent = accentForDarkBackground("#4f46e5");
    const dark = accentContrastInfo(darkAccent, DARK_TINT_SURFACE, "lighten");
    expect(dark.ratio).toBeGreaterThanOrEqual(4.5);
    expect(dark.passesAA).toBe(true);
  });

  it("fails for malformed colour input", () => {
    const info = accentContrastInfo(
      "not-a-colour",
      LIGHT_TINT_SURFACE,
      "darken",
    );
    expect(info.passesAA).toBe(false);
  });
});
