import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const setupShPath = join(repoRoot, "scripts", "setup-db.sh");
const setupPsPath = join(repoRoot, "scripts", "setup-db.ps1");
const tempDirectories: string[] = [];

function createTempDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "mitch-risk-setup-db-"));
  tempDirectories.push(directory);
  return directory;
}

function normalizeForBash(directory: string): string {
  return process.platform === "win32"
    ? directory.replace(/\\/g, "/")
    : directory;
}

function withPath(environment: NodeJS.ProcessEnv, directory: string) {
  const updatedEnvironment = { ...environment };
  const pathKey =
    Object.keys(updatedEnvironment).find(
      (key) => key.toUpperCase() === "PATH",
    ) ?? "PATH";
  const delimiter = process.platform === "win32" ? ";" : ":";
  updatedEnvironment[pathKey] = `${directory}${delimiter}${
    updatedEnvironment[pathKey] ?? ""
  }`;
  return updatedEnvironment;
}

function findBash(): string | null {
  if (process.platform !== "win32") return "bash";
  const candidates = [
    "C:\\Program Files\\Git\\bin\\bash.exe",
    "C:\\Program Files\\Git\\usr\\bin\\bash.exe",
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function findPowerShell(): string | null {
  if (process.platform === "win32") {
    const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
    const windowsPowerShell = join(
      systemRoot,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    if (existsSync(windowsPowerShell)) return windowsPowerShell;
  }
  const probe = spawnSync("pwsh", ["-NoProfile", "-Command", "exit 0"], {
    encoding: "utf8",
  });
  if (!probe.error && probe.status === 0) return "pwsh";
  return null;
}

const bashPath = findBash();
const powerShellPath = findPowerShell();
const testWithBash = bashPath ? it : it.skip;
const testWithPowerShell = powerShellPath ? it : it.skip;

afterEach(() => {
  for (const directory of tempDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function writeBashNpxStub(directory: string): void {
  const stubPath = join(directory, "npx");
  writeFileSync(
    stubPath,
    `#!/usr/bin/env bash
echo "$*" >> "$FAKE_NPX_LOG"
if [ "\${FAKE_NPX_FAIL_SEED:-0}" = "1" ] && [ "$*" = "prisma db seed" ]; then
  exit 3
fi
exit 0
`,
  );
  chmodSync(stubPath, 0o755);
}

function writePowerShellNpxStub(directory: string): void {
  const fakeScriptPath = join(directory, "fake-npx.cjs");
  writeFileSync(
    fakeScriptPath,
    `const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_NPX_LOG, args.join(" ") + "\\n");
if (process.env.FAKE_NPX_FAIL_SEED === "1" && args.join(" ") === "prisma db seed") {
  process.exit(3);
}
process.exit(0);
`,
  );
  writeFileSync(
    join(directory, "npx.cmd"),
    `@echo off\nnode "%~dp0fake-npx.cjs" %*\n`,
  );
  const shellStubPath = join(directory, "npx");
  writeFileSync(
    shellStubPath,
    `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_NPX_LOG, args.join(" ") + "\\n");
if (process.env.FAKE_NPX_FAIL_SEED === "1" && args.join(" ") === "prisma db seed") {
  process.exit(3);
}
process.exit(0);
`,
  );
  chmodSync(shellStubPath, 0o755);
}

describe("setup-db script configuration", () => {
  it("keys the default seed marker by DATABASE_URL and checks native exits", () => {
    const shell = readFileSync(setupShPath, "utf8");
    const powershell = readFileSync(setupPsPath, "utf8");
    expect(shell).toContain("createHash('sha256')");
    expect(shell).toContain("mitch-risk-seeded-");
    expect(powershell).toContain("createHash('sha256')");
    expect(powershell).toContain("mitch-risk-seeded-");
    expect(powershell).toContain("$LASTEXITCODE -ne 0");
  });
});

describe("setup-db.sh", () => {
  testWithBash(
    "uses a per-database seed marker and does not mark a failed seed",
    () => {
      const stubDirectory = createTempDirectory();
      const markerDirectory = createTempDirectory();
      const logPath = join(markerDirectory, "npx.log");
      writeBashNpxStub(stubDirectory);
      const baseEnvironment = withPath({ ...process.env }, stubDirectory);
      baseEnvironment.FAKE_NPX_LOG = normalizeForBash(logPath);
      baseEnvironment.TMPDIR = normalizeForBash(markerDirectory);
      delete baseEnvironment.SEED_MARKER;
      delete baseEnvironment.SKIP_SEED;

      const run = (url: string) =>
        spawnSync(bashPath!, ["scripts/setup-db.sh"], {
          cwd: repoRoot,
          encoding: "utf8",
          env: { ...baseEnvironment, DATABASE_URL: url },
        });

      expect(run("postgresql://u:p@localhost/db_one").status).toBe(0);
      expect(readFileSync(logPath, "utf8").trim().split("\n")).toEqual([
        "prisma migrate deploy",
        "prisma db seed",
      ]);
      expect(
        readdirSync(markerDirectory).filter((name) =>
          name.startsWith("mitch-risk-seeded-"),
        ),
      ).toHaveLength(1);

      expect(run("postgresql://u:p@localhost/db_one").status).toBe(0);
      expect(readFileSync(logPath, "utf8").trim().split("\n")).toEqual([
        "prisma migrate deploy",
        "prisma db seed",
        "prisma migrate deploy",
      ]);

      expect(run("postgresql://u:p@localhost/db_two").status).toBe(0);
      expect(
        readdirSync(markerDirectory).filter((name) =>
          name.startsWith("mitch-risk-seeded-"),
        ),
      ).toHaveLength(2);

      const failed = spawnSync(bashPath!, ["scripts/setup-db.sh"], {
        cwd: repoRoot,
        encoding: "utf8",
        env: {
          ...baseEnvironment,
          DATABASE_URL: "postgresql://u:p@localhost/db_three",
          FAKE_NPX_FAIL_SEED: "1",
        },
      });
      expect(failed.status).not.toBe(0);
      expect(
        readdirSync(markerDirectory).filter((name) =>
          name.startsWith("mitch-risk-seeded-"),
        ),
      ).toHaveLength(2);
    },
  );
});

describe("setup-db.ps1", () => {
  testWithPowerShell(
    "uses a per-database seed marker and fails when seeding fails",
    () => {
      const stubDirectory = createTempDirectory();
      const markerDirectory = createTempDirectory();
      const logPath = join(markerDirectory, "npx.log");
      writePowerShellNpxStub(stubDirectory);
      const baseEnvironment = withPath({ ...process.env }, stubDirectory);
      baseEnvironment.FAKE_NPX_LOG = logPath;
      baseEnvironment.TEMP = markerDirectory;
      delete baseEnvironment.SEED_MARKER;
      delete baseEnvironment.SKIP_SEED;

      const run = (url: string, extra: Record<string, string> = {}) =>
        spawnSync(
          powerShellPath!,
          [
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            setupPsPath,
          ],
          {
            cwd: repoRoot,
            encoding: "utf8",
            env: { ...baseEnvironment, DATABASE_URL: url, ...extra },
          },
        );

      expect(run("postgresql://u:p@localhost/db_one").status).toBe(0);
      expect(readFileSync(logPath, "utf8").trim().split(/\r?\n/)).toEqual([
        "prisma migrate deploy",
        "prisma db seed",
      ]);
      expect(
        readdirSync(markerDirectory).filter((name) =>
          name.startsWith("mitch-risk-seeded-"),
        ),
      ).toHaveLength(1);

      const failed = run("postgresql://u:p@localhost/db_two", {
        FAKE_NPX_FAIL_SEED: "1",
      });
      expect(failed.status).not.toBe(0);
      expect(
        readdirSync(markerDirectory).filter((name) =>
          name.startsWith("mitch-risk-seeded-"),
        ),
      ).toHaveLength(1);
    },
  );
});
