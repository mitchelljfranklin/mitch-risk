import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const dockerfile = readFileSync("Dockerfile", "utf8");
const stages = dockerfile
  .split(/\r?\n(?=FROM )/)
  .map((stage) => stage.trim())
  .filter((stage) => stage.length > 0);

function getStage(source: string): string {
  return stages.find((entry) => entry.startsWith(source)) ?? "";
}

const runtimeBaseStage = getStage("FROM debian:trixie-slim AS runtime-base");
const prodDepsStage = getStage("FROM base AS prod-deps");
const runnerStage = getStage("FROM runtime-base AS runner");

describe("Dockerfile production runtime", () => {
  it("derives the runner from a package-manager-free base with only the Node binary", () => {
    expect(runtimeBaseStage.startsWith("FROM debian:trixie-slim")).toBe(true);
    expect(runtimeBaseStage).toContain(
      "COPY --from=base /usr/local/bin/node /usr/local/bin/node",
    );
    expect(runtimeBaseStage).not.toMatch(/\bnpm\b|\bnpx\b|\bcorepack\b/);
    expect(runnerStage.startsWith("FROM runtime-base AS runner")).toBe(true);
    expect(runnerStage).not.toMatch(/\bnpm\b|\bnpx\b|\bcorepack\b/);
  });

  it("prunes production dependencies in a build stage, not the runtime stage", () => {
    expect(prodDepsStage).toContain(
      "RUN npm prune --production --legacy-peer-deps",
    );
    expect(runnerStage).toContain(
      "COPY --from=prod-deps /app/node_modules ./node_modules",
    );
  });

  it("runs Prisma migrations and seeding directly through Node", () => {
    const cmdLine =
      runnerStage.split(/\r?\n/).find((line) => line.startsWith("CMD ")) ?? "";
    expect(cmdLine).toContain(
      "node node_modules/prisma/build/index.js migrate deploy",
    );
    expect(cmdLine).toContain(
      "node node_modules/prisma/build/index.js db seed",
    );
    expect(cmdLine).not.toMatch(/\bnpx\s/);
  });

  it("keeps the runtime container running as the non-root node user", () => {
    expect(runnerStage).toContain("USER node");
  });
});
