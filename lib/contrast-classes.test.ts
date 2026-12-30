import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const SOURCE_DIRECTORIES = ["app", "components", "emails", "hooks"];

function collectSourceFiles(directory: string): string[] {
  const entries = readdirSync(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }
    if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      files.push(fullPath);
    }
  }
  return files;
}

const sourceFiles = SOURCE_DIRECTORIES.flatMap(collectSourceFiles);

function findOffendingFiles(pattern: RegExp): string[] {
  const offending: string[] = [];
  for (const file of sourceFiles) {
    pattern.lastIndex = 0;
    if (pattern.test(readFileSync(file, "utf8"))) {
      offending.push(file);
    }
  }
  return offending;
}

const LOW_OPACITY_TEXT_PATTERN =
  /\btext-(?:muted-foreground|foreground|destructive|success|warning|info|destructive-text|success-text|warning-text|info-text)\/(\[[^\]]+\]|\d{1,3})(?![0-9a-zA-Z_-])/g;

function opacityPercentage(rawOpacity: string): number {
  if (rawOpacity.startsWith("[")) {
    const inner = rawOpacity.slice(1, -1).trim();
    if (inner.endsWith("%")) {
      const parsedPercent = Number.parseFloat(inner.slice(0, -1));
      return Number.isNaN(parsedPercent) ? 0 : parsedPercent;
    }
    const parsed = Number.parseFloat(inner);
    return Number.isNaN(parsed) ? 0 : parsed * 100;
  }
  return Number(rawOpacity);
}

function findLowOpacityFiles(): string[] {
  const offending = new Set<string>();
  for (const file of sourceFiles) {
    const content = readFileSync(file, "utf8");
    for (const match of content.matchAll(LOW_OPACITY_TEXT_PATTERN)) {
      const rawOpacity = match[1];
      if (!rawOpacity) {
        continue;
      }
      if (opacityPercentage(rawOpacity) < 70) {
        offending.add(file);
      }
    }
  }
  return [...offending];
}

describe("text contrast class guards", () => {
  it("never uses the --success fill token as a text colour", () => {
    expect(findOffendingFiles(/text-\[var\(--success\)\]/g)).toEqual([]);
  });

  it("never dims status or muted text with low-opacity colour utilities", () => {
    expect(findLowOpacityFiles()).toEqual([]);
  });

  it("reduces solid destructive fills in dark mode for white text", () => {
    const stepper = readFileSync("components/ui/stepper.tsx", "utf8");
    expect(stepper).toContain(
      "dark:group-data-[state=error]:bg-destructive/60",
    );
  });

  it("treats single-digit, numeric, and arbitrary low opacities as failures", () => {
    expect(opacityPercentage("5")).toBe(5);
    expect(opacityPercentage("50")).toBe(50);
    expect(opacityPercentage("[0.5]")).toBeCloseTo(50);
    expect(opacityPercentage("[35%]")).toBe(35);
    expect(opacityPercentage("70")).toBe(70);
  });
});
