import { getAppearanceSettings } from "@/lib/settings";

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function hexToRgb(hex: string): [number, number, number] | null {
  if (!HEX_COLOR_PATTERN.test(hex)) return null;
  const clean = hex.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

const DARK_ACCENT_MIN_LUMINANCE = 0.14;

function srgbChannelToLinear(channel: number): number {
  const normalized = channel / 255;
  if (normalized <= 0.04045) return normalized / 12.92;
  return Math.pow((normalized + 0.055) / 1.055, 2.4);
}

function linearChannelToSrgb(channel: number): number {
  const clamped = Math.min(1, Math.max(0, channel));
  if (clamped <= 0.0031308) return clamped * 12.92;
  return 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

type OklchColor = {
  lightness: number;
  chroma: number;
  hue: number;
};

function rgbToOklch(red: number, green: number, blue: number): OklchColor {
  const linearRed = srgbChannelToLinear(red);
  const linearGreen = srgbChannelToLinear(green);
  const linearBlue = srgbChannelToLinear(blue);

  const l =
    0.4122214708 * linearRed +
    0.5363325363 * linearGreen +
    0.0514459929 * linearBlue;
  const m =
    0.2119034982 * linearRed +
    0.6806995451 * linearGreen +
    0.1073969566 * linearBlue;
  const s =
    0.0883024619 * linearRed +
    0.2817188376 * linearGreen +
    0.6299787005 * linearBlue;

  const lRoot = Math.cbrt(l);
  const mRoot = Math.cbrt(m);
  const sRoot = Math.cbrt(s);

  const lightness =
    0.2104542553 * lRoot + 0.793617785 * mRoot - 0.0040720468 * sRoot;
  const a = 1.9779984951 * lRoot - 2.428592205 * mRoot + 0.4505937099 * sRoot;
  const b = 0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.808675766 * sRoot;

  return {
    lightness,
    chroma: Math.sqrt(a * a + b * b),
    hue: Math.atan2(b, a),
  };
}

function oklchToRgb(color: OklchColor): [number, number, number] {
  let chroma = color.chroma;
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const a = chroma * Math.cos(color.hue);
    const b = chroma * Math.sin(color.hue);

    const lRoot = color.lightness + 0.3963377774 * a + 0.2158037573 * b;
    const mRoot = color.lightness - 0.1055613458 * a - 0.0638541728 * b;
    const sRoot = color.lightness - 0.0894841775 * a - 1.291485548 * b;

    const l = lRoot * lRoot * lRoot;
    const m = mRoot * mRoot * mRoot;
    const s = sRoot * sRoot * sRoot;

    const linearRed = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const linearGreen = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const linearBlue = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

    const isInGamut = [linearRed, linearGreen, linearBlue].every(
      (channel) => channel >= -0.0001 && channel <= 1.0001,
    );
    if (isInGamut) {
      return [
        Math.round(linearChannelToSrgb(linearRed) * 255),
        Math.round(linearChannelToSrgb(linearGreen) * 255),
        Math.round(linearChannelToSrgb(linearBlue) * 255),
      ];
    }

    chroma *= 0.9;
  }

  const grey = Math.round(linearChannelToSrgb(color.lightness ** 3) * 255);
  return [grey, grey, grey];
}

function rgbToHex(red: number, green: number, blue: number): string {
  return `#${[red, green, blue]
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}

function oklchToHex(color: OklchColor): string {
  const [red, green, blue] = oklchToRgb(color);
  return rgbToHex(red, green, blue);
}

export function accentForDarkBackground(hex: string): string {
  if (relativeLuminance(hex) >= DARK_ACCENT_MIN_LUMINANCE) {
    return hex;
  }

  const rgb = hexToRgb(hex);
  if (!rgb) {
    return hex;
  }

  const baseColor = rgbToOklch(rgb[0], rgb[1], rgb[2]);
  let low = baseColor.lightness;
  let high = 1;

  for (let iteration = 0; iteration < 28; iteration += 1) {
    const middle = (low + high) / 2;
    const candidate = oklchToHex({ ...baseColor, lightness: middle });
    if (relativeLuminance(candidate) < DARK_ACCENT_MIN_LUMINANCE) {
      low = middle;
    } else {
      high = middle;
    }
  }

  let lightness = high;
  let candidate = oklchToHex({ ...baseColor, lightness });
  while (
    relativeLuminance(candidate) < DARK_ACCENT_MIN_LUMINANCE &&
    lightness < 1
  ) {
    lightness = Math.min(1, lightness + 0.002);
    candidate = oklchToHex({ ...baseColor, lightness });
  }

  return candidate;
}

export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map(srgbChannelToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function foregroundFor(hex: string): string {
  return relativeLuminance(hex) > 0.4 ? "oklch(0.205 0 0)" : "oklch(0.985 0 0)";
}

export async function ThemeTokens() {
  const appearance = await getAppearanceSettings().catch((err) => {
    console.error(
      "Failed to load appearance settings for theme tokens:",
      err instanceof Error ? err.message : String(err),
    );
    return {
      primaryHex: "",
      secondaryHex: "",
      ragGreenHex: "",
      ragAmberHex: "",
      ragRedHex: "",
      ragUnscoredHex: "",
      borderRadius: 10,
      logoKey: "",
    };
  });
  const {
    primaryHex,
    secondaryHex,
    ragGreenHex,
    ragAmberHex,
    ragRedHex,
    ragUnscoredHex,
    borderRadius,
  } = appearance;

  // Primary brand tokens are applied to both themes. A custom primary that is
  // too dark for the dark background is lightened in OKLCH (same hue) until it
  // reaches the contrast floor, instead of falling back to the default indigo.
  // Secondary stays on the tuned light palette; RAG colours and radius are
  // theme-agnostic.
  const lightTokens: string[] = [];
  const darkTokens: string[] = [];
  const universalTokens: string[] = [];

  if (primaryHex) {
    const darkAccent = accentForDarkBackground(primaryHex);
    lightTokens.push(`--primary: ${primaryHex};`);
    lightTokens.push(`--primary-foreground: ${foregroundFor(primaryHex)};`);
    lightTokens.push(`--ring: ${primaryHex};`);
    lightTokens.push(`--sidebar-primary: ${primaryHex};`);
    lightTokens.push(`--sidebar-ring: ${primaryHex};`);
    lightTokens.push(
      `--sidebar-primary-foreground: ${foregroundFor(primaryHex)};`,
    );

    darkTokens.push(`--primary: ${darkAccent};`);
    darkTokens.push(`--primary-foreground: ${foregroundFor(darkAccent)};`);
    darkTokens.push(`--ring: ${darkAccent};`);
    darkTokens.push(`--sidebar-primary: ${darkAccent};`);
    darkTokens.push(`--sidebar-ring: ${darkAccent};`);
    darkTokens.push(
      `--sidebar-primary-foreground: ${foregroundFor(darkAccent)};`,
    );
  }

  if (secondaryHex) {
    lightTokens.push(`--secondary: ${secondaryHex};`);
    lightTokens.push(`--secondary-foreground: ${foregroundFor(secondaryHex)};`);
  }

  if (ragGreenHex) universalTokens.push(`--rag-green: ${ragGreenHex};`);
  if (ragAmberHex) universalTokens.push(`--rag-amber: ${ragAmberHex};`);
  if (ragRedHex) universalTokens.push(`--rag-red: ${ragRedHex};`);
  if (ragUnscoredHex)
    universalTokens.push(`--rag-unscored: ${ragUnscoredHex};`);

  universalTokens.push(`--radius: ${borderRadius / 16}rem;`);

  if (
    lightTokens.length === 0 &&
    darkTokens.length === 0 &&
    universalTokens.length === 0
  ) {
    return null;
  }

  const css = [
    lightTokens.length > 0
      ? `:root:not(.dark) { ${lightTokens.join(" ")} }`
      : "",
    darkTokens.length > 0 ? `.dark { ${darkTokens.join(" ")} }` : "",
    universalTokens.length > 0 ? `:root { ${universalTokens.join(" ")} }` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}
