import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("demo seed completed assessments", () => {
  it.each(["prisma/seed-demo.ts", "prisma/seed-radar-demo.ts"])(
    "%s sets completedAt whenever it marks an assessment COMPLETED",
    (file) => {
      const source = readFileSync(file, "utf8");
      const lines = source.split(/\r?\n/);
      const completedLineIndexes: number[] = [];
      for (const [index, line] of lines.entries()) {
        if (line.includes('status: "COMPLETED"')) {
          completedLineIndexes.push(index);
        }
      }
      expect(completedLineIndexes.length).toBeGreaterThan(0);
      for (const index of completedLineIndexes) {
        const blockLines = [lines[index]];
        for (let offset = index + 1; offset < lines.length; offset++) {
          blockLines.push(lines[offset]);
          if (lines[offset].includes("}")) break;
        }
        expect(blockLines.join("\n")).toContain("completedAt");
      }
    },
  );
});
