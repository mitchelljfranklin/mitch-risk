import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("docker publish workflow input safety", () => {
  it("passes workflow_dispatch tags through environment variables and validates them", () => {
    const workflow = readFileSync(
      ".github/workflows/docker-publish.yml",
      "utf8",
    );
    const lines = workflow.split(/\r?\n/);
    const inputTagLines = lines.filter((line) => line.includes("inputs.tag"));

    expect(inputTagLines).toHaveLength(2);
    for (const line of inputTagLines) {
      expect(line).toMatch(/^\s*INPUT_TAG:\s*\$\{\{\s*inputs\.tag\s*\}\}\s*$/);
    }
    expect(workflow).toContain('TAG="$INPUT_TAG"');
    expect(workflow).toContain("^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$");
  });
});
