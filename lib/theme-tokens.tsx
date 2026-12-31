import { getAppearanceSettings } from "@/lib/settings";
import {
  accentForDarkBackground,
  DARK_TINT_SURFACE,
  foregroundFor,
  LIGHT_TINT_SURFACE,
  textColorForTint,
} from "@/lib/theme-colors";

export async function ThemeTokens() {
  const appearance = await getAppearanceSettings().catch((err) => {
    console.error(
      "Failed to load appearance settings for theme tokens:",
      err instanceof Error ? err.message : String(err),
    );
    return {
      primaryHex: "",
      secondaryHex: "",
      borderRadius: 10,
      logoKey: "",
    };
  });
  const { primaryHex, secondaryHex, borderRadius } = appearance;

  // Primary brand tokens are applied to both themes. A custom primary that is
  // too dark for the dark background is lightened in OKLCH (same hue) until it
  // reaches the contrast floor, instead of falling back to the default indigo.
  // Secondary stays on the tuned light palette; radius is theme-agnostic.
  const lightTokens: string[] = [];
  const darkTokens: string[] = [];
  const universalTokens: string[] = [];

  if (primaryHex) {
    const darkAccent = accentForDarkBackground(primaryHex);
    lightTokens.push(`--primary: ${primaryHex};`);
    lightTokens.push(`--primary-foreground: ${foregroundFor(primaryHex)};`);
    lightTokens.push(
      `--primary-text: ${textColorForTint(primaryHex, LIGHT_TINT_SURFACE, "darken")};`,
    );
    lightTokens.push(`--ring: ${primaryHex};`);
    lightTokens.push(`--sidebar-primary: ${primaryHex};`);
    lightTokens.push(`--sidebar-ring: ${primaryHex};`);
    lightTokens.push(
      `--sidebar-primary-foreground: ${foregroundFor(primaryHex)};`,
    );

    darkTokens.push(`--primary: ${darkAccent};`);
    darkTokens.push(`--primary-foreground: ${foregroundFor(darkAccent)};`);
    darkTokens.push(
      `--primary-text: ${textColorForTint(darkAccent, DARK_TINT_SURFACE, "lighten")};`,
    );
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
