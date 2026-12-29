import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("security policy supported versions", () => {
  it("lists the current release line as supported", () => {
    const packageJson = JSON.parse(readFileSync("package.json", "utf8")) as {
      version: string;
    };
    const [major, minor] = packageJson.version.split(".");
    const releaseLine = `${major}.${minor}`;
    const securityPolicy = readFileSync("SECURITY.md", "utf8");

    expect(securityPolicy).toContain(`| ${releaseLine}.x`);
    expect(securityPolicy).not.toContain(`| ${major}.${Number(minor) - 1}.x`);
  });
});
