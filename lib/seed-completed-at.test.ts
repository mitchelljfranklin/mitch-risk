import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("demo seed completed assessments", () => {
  it.each(["prisma/seed-demo.ts", "prisma/seed-radar-demo.ts"])(
    "%s sets completedAt whenever it marks an assessment COMPLETED",
    (file) => {
      const source = readFileSync(file, "utf8");
      const completedLines = source
        .split(/\r?\n/)
        .filter((line) => line.includes('status: "COMPLETED"'));
      expect(completedLines.length).toBeGreaterThan(0);
      for (const line of completedLines) {
        expect(line).toContain("completedAt");
      }
    },
  );
});
