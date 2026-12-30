import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SCAN_ROOTS = ["app", "components", "hooks", "lib"];
const SKIPPED_SEGMENTS = new Set([
  "generated",
  "node_modules",
  ".next",
  "dist",
  "test-results",
  ".storage",
]);
const PRISMA_IMPORT_PATTERN =
  /from\s+["'](?:@\/lib\/prisma|\.[^"']*\/lib\/prisma)["']/;
const DYNAMIC_PRISMA_IMPORT_PATTERN =
  /import\(\s*["'](?:@\/lib\/prisma|\.[^"']*\/lib\/prisma)["']\s*\)/;
const PRISMA_CLIENT_CONSTRUCTOR_PATTERN = /\bnew\s+PrismaClient\b/;

function collectProductionFiles(
  directory: string,
  files: string[] = [],
): string[] {
  for (const entry of readdirSync(directory)) {
    const fullPath = join(directory, entry);
    if (SKIPPED_SEGMENTS.has(entry)) continue;
    if (statSync(fullPath).isDirectory()) {
      collectProductionFiles(fullPath, files);
    } else if (
      (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
      !entry.endsWith(".test.ts") &&
      !entry.endsWith(".test.tsx") &&
      !entry.endsWith(".spec.ts")
    ) {
      files.push(fullPath.replaceAll("\\", "/"));
    }
  }
  return files;
}

describe("Prisma data-access boundary", () => {
  it("keeps Prisma client imports inside lib/db", () => {
    const violations: string[] = [];
    for (const root of SCAN_ROOTS) {
      for (const file of collectProductionFiles(root)) {
        if (file.startsWith("lib/db/") || file === "lib/prisma.ts") {
          continue;
        }
        const source = readFileSync(file, "utf8");
        if (
          PRISMA_IMPORT_PATTERN.test(source) ||
          DYNAMIC_PRISMA_IMPORT_PATTERN.test(source) ||
          PRISMA_CLIENT_CONSTRUCTOR_PATTERN.test(source)
        ) {
          violations.push(file);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
