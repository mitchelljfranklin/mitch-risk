import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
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
  it("always runs the idempotent seed without file markers and checks native exits", () => {
    const shell = readFileSync(setupShPath, "utf8");
    const powershell = readFileSync(setupPsPath, "utf8");
    expect(shell).toContain("prisma db seed");
    expect(shell).toContain("SKIP_SEED");
    expect(shell).not.toContain("SEED_MARKER");
    expect(shell).not.toContain("mitch-risk-seeded-");
    expect(shell).not.toContain("createHash('sha256')");
    expect(powershell).toContain("prisma db seed");
    expect(powershell).toContain("SKIP_SEED");
    expect(powershell).not.toContain("SEED_MARKER");
    expect(powershell).not.toContain("mitch-risk-seeded-");
    expect(powershell).not.toContain("createHash('sha256')");
    expect(powershell).toContain("$LASTEXITCODE -ne 0");
  });
});

describe("setup-db.sh", () => {
  testWithBash("seeds on every run and does not cache a failed seed", () => {
    const stubDirectory = createTempDirectory();
    const logDirectory = createTempDirectory();
    const logPath = join(logDirectory, "npx.log");
    writeBashNpxStub(stubDirectory);
    const baseEnvironment = withPath({ ...process.env }, stubDirectory);
    baseEnvironment.FAKE_NPX_LOG = normalizeForBash(logPath);
    delete baseEnvironment.SEED_MARKER;
    delete baseEnvironment.SKIP_SEED;

    const run = (url: string, extra: Record<string, string> = {}) =>
      spawnSync(bashPath!, ["scripts/setup-db.sh"], {
        cwd: repoRoot,
        encoding: "utf8",
        env: { ...baseEnvironment, DATABASE_URL: url, ...extra },
      });
    const readLog = () => readFileSync(logPath, "utf8").trim().split(/\r?\n/);

    expect(run("postgresql://u:p@localhost/db_one").status).toBe(0);
    expect(readLog()).toEqual(["prisma migrate deploy", "prisma db seed"]);

    expect(run("postgresql://u:p@localhost/db_one").status).toBe(0);
    expect(readLog()).toEqual([
      "prisma migrate deploy",
      "prisma db seed",
      "prisma migrate deploy",
      "prisma db seed",
    ]);

    expect(
      run("postgresql://u:p@localhost/db_one", { SKIP_SEED: "true" }).status,
    ).toBe(0);
    expect(readLog().slice(-1)).toEqual(["prisma migrate deploy"]);

    const failed = run("postgresql://u:p@localhost/db_three", {
      FAKE_NPX_FAIL_SEED: "1",
    });
    expect(failed.status).not.toBe(0);
    expect(readLog().slice(-2)).toEqual([
      "prisma migrate deploy",
      "prisma db seed",
    ]);

    expect(run("postgresql://u:p@localhost/db_three").status).toBe(0);
    expect(readLog().slice(-2)).toEqual([
      "prisma migrate deploy",
      "prisma db seed",
    ]);
  });
});

describe("setup-db.ps1", () => {
  testWithPowerShell("seeds on every run and fails when seeding fails", () => {
    const stubDirectory = createTempDirectory();
    const logDirectory = createTempDirectory();
    const logPath = join(logDirectory, "npx.log");
    writePowerShellNpxStub(stubDirectory);
    const baseEnvironment = withPath({ ...process.env }, stubDirectory);
    baseEnvironment.FAKE_NPX_LOG = logPath;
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
    const readLog = () => readFileSync(logPath, "utf8").trim().split(/\r?\n/);

    expect(run("postgresql://u:p@localhost/db_one").status).toBe(0);
    expect(readLog()).toEqual(["prisma migrate deploy", "prisma db seed"]);

    expect(run("postgresql://u:p@localhost/db_one").status).toBe(0);
    expect(readLog()).toEqual([
      "prisma migrate deploy",
      "prisma db seed",
      "prisma migrate deploy",
      "prisma db seed",
    ]);

    expect(
      run("postgresql://u:p@localhost/db_one", { SKIP_SEED: "true" }).status,
    ).toBe(0);
    expect(readLog().slice(-1)).toEqual(["prisma migrate deploy"]);

    const failed = run("postgresql://u:p@localhost/db_two", {
      FAKE_NPX_FAIL_SEED: "1",
    });
    expect(failed.status).not.toBe(0);
    expect(readLog().slice(-2)).toEqual([
      "prisma migrate deploy",
      "prisma db seed",
    ]);

    expect(run("postgresql://u:p@localhost/db_two").status).toBe(0);
    expect(readLog().slice(-2)).toEqual([
      "prisma migrate deploy",
      "prisma db seed",
    ]);
  });
});
