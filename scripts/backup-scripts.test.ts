import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

import { afterEach, describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const backupShPath = join(repoRoot, "scripts", "backup.sh");
const backupPsPath = join(repoRoot, "scripts", "backup.ps1");
const tempDirectories: string[] = [];

const PROCESS_TIMEOUT_MS = 20_000;
const TEST_TIMEOUT_MS = 30_000;

function createTempDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "mitch-risk-backup-"));
  tempDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of tempDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function findBash(): string | null {
  if (process.platform !== "win32") {
    return "bash";
  }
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
    if (existsSync(windowsPowerShell)) {
      return windowsPowerShell;
    }
  }
  const probe = spawnSync("pwsh", ["-NoProfile", "-Command", "exit 0"], {
    encoding: "utf8",
    timeout: PROCESS_TIMEOUT_MS,
  });
  if (!probe.error && probe.status === 0) {
    return "pwsh";
  }
  return null;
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

function withoutPasswordEnvironment(
  environment: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  const updatedEnvironment = { ...environment };
  for (const key of Object.keys(updatedEnvironment)) {
    if (
      key.toUpperCase() === "PGPASSWORD" ||
      key.toUpperCase() === "PGPASSFILE"
    ) {
      delete updatedEnvironment[key];
    }
  }
  return updatedEnvironment;
}

function writeBashPgDumpStub(directory: string): void {
  const stubPath = join(directory, "pg_dump");
  writeFileSync(
    stubPath,
    `#!/usr/bin/env bash
if [ "\${FAKE_PG_DUMP_FAIL:-0}" = "1" ]; then
  echo "partial dump"
  exit 1
fi
echo "CREATE TABLE fake_backup(id int);"
echo "password=\${PGPASSWORD:-}"
`,
  );
  chmodSync(stubPath, 0o755);
}

function writePowerShellPgDumpStub(directory: string): void {
  const fakeScriptPath = join(directory, "fake-pg-dump.cjs");
  writeFileSync(
    fakeScriptPath,
    `const fs = require("node:fs");
const args = process.argv.slice(2);
const fileFlagIndex = args.indexOf("-f");
const outputFile = fileFlagIndex >= 0 ? args[fileFlagIndex + 1] : null;
const shouldFail = process.env.FAKE_PG_DUMP_FAIL === "1";
const content = shouldFail
  ? "partial dump\\n"
  : "CREATE TABLE fake_backup(id int);\\npassword=" + (process.env.PGPASSWORD ?? "") + "\\n";
if (outputFile) {
  fs.writeFileSync(outputFile, content);
} else {
  process.stdout.write(content);
}
process.exit(shouldFail ? 1 : 0);
`,
  );
  if (process.platform === "win32") {
    writeFileSync(
      join(directory, "pg_dump.cmd"),
      `@echo off\nnode "%~dp0fake-pg-dump.cjs" %*\n`,
    );
  }
  const shellStubPath = join(directory, "pg_dump");
  writeFileSync(
    shellStubPath,
    `#!/usr/bin/env bash\nexec node "$(dirname "$0")/fake-pg-dump.cjs" "$@"\n`,
  );
  chmodSync(shellStubPath, 0o755);
}

function normalizeForBash(directory: string): string {
  return process.platform === "win32"
    ? directory.replace(/\\/g, "/")
    : directory;
}

const bashPath = findBash();
const powerShellPath = findPowerShell();
const testWithBash = bashPath ? it : it.skip;
const testWithPowerShell = powerShellPath ? it : it.skip;

function defineBashTest(name: string, run: () => void) {
  return testWithBash(name, run, TEST_TIMEOUT_MS);
}

function definePowerShellTest(name: string, run: () => void) {
  return testWithPowerShell(name, run, TEST_TIMEOUT_MS);
}

describe("backup scripts configuration", () => {
  it("requires explicit credentials with no hardcoded password fallback", () => {
    const backupSh = readFileSync(backupShPath, "utf8");
    const backupPs = readFileSync(backupPsPath, "utf8");

    expect(backupSh).not.toContain("PGPASSWORD:-mitch");
    expect(backupSh).toContain("PGPASSWORD:-");
    expect(backupSh).toContain("PGPASSFILE");
    expect(backupSh).toContain("set -euo pipefail");
    expect(backupSh).toContain(".partial.");
    expect(backupSh).toContain("trap cleanup EXIT");
    expect(backupSh).not.toContain("mapfile");
    if (process.platform !== "win32") {
      expect(statSync(backupShPath).mode & 0o111).not.toBe(0);
    }

    expect(backupPs).not.toContain('$env:PGPASSWORD = "mitch"');
    expect(backupPs).toContain("PGPASSFILE");
    expect(backupPs).toContain("$LASTEXITCODE -ne 0");
    expect(backupPs).toContain("Move-Item");
    expect(backupPs).toContain("partialFilename");
  });
});

describe("backup.sh", () => {
  defineBashTest(
    "fails before dumping when no password or pgpass file is configured",
    () => {
      const backupDirectory = createTempDirectory();
      const result = spawnSync(bashPath!, ["scripts/backup.sh"], {
        cwd: repoRoot,
        encoding: "utf8",
        timeout: PROCESS_TIMEOUT_MS,
        env: withoutPasswordEnvironment({
          ...process.env,
          BACKUP_DIR: normalizeForBash(backupDirectory),
        }),
      });

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("No database password configured");
      expect(readdirSync(backupDirectory)).toEqual([]);
    },
  );

  defineBashTest("writes a gzipped backup atomically using PGPASSWORD", () => {
    const stubDirectory = createTempDirectory();
    const backupDirectory = createTempDirectory();
    writeBashPgDumpStub(stubDirectory);
    const environment = withPath(
      withoutPasswordEnvironment(process.env),
      stubDirectory,
    );
    environment.PGPASSWORD = "secret-from-env";
    environment.BACKUP_DIR = normalizeForBash(backupDirectory);

    const result = spawnSync(bashPath!, ["scripts/backup.sh"], {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: PROCESS_TIMEOUT_MS,
      env: environment,
    });

    expect(result.status).toBe(0);
    const files = readdirSync(backupDirectory);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^mitch_risk_\d{8}_\d{6}\.sql\.gz$/);
    const content = gunzipSync(
      readFileSync(join(backupDirectory, files[0]!)),
    ).toString("utf8");
    expect(content).toContain("CREATE TABLE fake_backup");
    expect(content).toContain("password=secret-from-env");
  });

  defineBashTest(
    "removes partial output and exits nonzero on dump failure",
    () => {
      const stubDirectory = createTempDirectory();
      const backupDirectory = createTempDirectory();
      writeBashPgDumpStub(stubDirectory);
      const environment = withPath(
        withoutPasswordEnvironment(process.env),
        stubDirectory,
      );
      environment.PGPASSWORD = "secret-from-env";
      environment.BACKUP_DIR = normalizeForBash(backupDirectory);
      environment.FAKE_PG_DUMP_FAIL = "1";

      const result = spawnSync(bashPath!, ["scripts/backup.sh"], {
        cwd: repoRoot,
        encoding: "utf8",
        timeout: PROCESS_TIMEOUT_MS,
        env: environment,
      });

      expect(result.status).not.toBe(0);
      expect(result.stdout).toContain("Backing up");
      expect(readdirSync(backupDirectory)).toEqual([]);
    },
  );

  defineBashTest("rotates old backups keeping the newest seven", () => {
    const stubDirectory = createTempDirectory();
    const backupDirectory = createTempDirectory();
    writeBashPgDumpStub(stubDirectory);
    for (let index = 0; index < 8; index += 1) {
      writeFileSync(
        join(backupDirectory, `mitch_risk_20000101_00000${index}.sql.gz`),
        "old",
      );
    }
    const environment = withPath(
      withoutPasswordEnvironment(process.env),
      stubDirectory,
    );
    environment.PGPASSWORD = "secret-from-env";
    environment.BACKUP_DIR = normalizeForBash(backupDirectory);

    const result = spawnSync(bashPath!, ["scripts/backup.sh"], {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: PROCESS_TIMEOUT_MS,
      env: environment,
    });

    expect(result.status).toBe(0);
    const files = readdirSync(backupDirectory).sort();
    expect(files).toHaveLength(7);
    expect(files).not.toContain("mitch_risk_20000101_000000.sql.gz");
    expect(files).not.toContain("mitch_risk_20000101_000001.sql.gz");
  });
});

describe("backup.ps1", () => {
  definePowerShellTest(
    "fails before dumping when no password or pgpass file is configured",
    () => {
      const backupDirectory = createTempDirectory();
      const result = spawnSync(
        powerShellPath!,
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          backupPsPath,
          "-BackupDir",
          backupDirectory,
        ],
        {
          cwd: repoRoot,
          encoding: "utf8",
          timeout: PROCESS_TIMEOUT_MS,
          env: withoutPasswordEnvironment(process.env),
        },
      );

      expect(result.status).not.toBe(0);
      expect(`${result.stdout}${result.stderr}`).toContain(
        "No database password configured",
      );
      expect(readdirSync(backupDirectory)).toEqual([]);
    },
  );

  definePowerShellTest(
    "writes a backup atomically and honors the password parameter",
    () => {
      const stubDirectory = createTempDirectory();
      const backupDirectory = createTempDirectory();
      writePowerShellPgDumpStub(stubDirectory);
      const environment = withPath(
        withoutPasswordEnvironment(process.env),
        stubDirectory,
      );

      const result = spawnSync(
        powerShellPath!,
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          backupPsPath,
          "-BackupDir",
          backupDirectory,
          "-Password",
          "secret-from-parameter",
        ],
        {
          cwd: repoRoot,
          encoding: "utf8",
          timeout: PROCESS_TIMEOUT_MS,
          env: environment,
        },
      );

      expect(result.status).toBe(0);
      const files = readdirSync(backupDirectory);
      expect(files).toHaveLength(1);
      expect(files[0]).toMatch(/^mitch_risk_\d{8}_\d{6}\.sql$/);
      const content = readFileSync(join(backupDirectory, files[0]!), "utf8");
      expect(content).toContain("CREATE TABLE fake_backup");
      expect(content).toContain("password=secret-from-parameter");
    },
  );

  definePowerShellTest(
    "honors PGPASSWORD and BACKUP_DIR environment variables",
    () => {
      const stubDirectory = createTempDirectory();
      const backupDirectory = createTempDirectory();
      writePowerShellPgDumpStub(stubDirectory);
      const environment = withPath(
        withoutPasswordEnvironment(process.env),
        stubDirectory,
      );
      environment.PGPASSWORD = "secret-from-environment";
      environment.BACKUP_DIR = backupDirectory;

      const result = spawnSync(
        powerShellPath!,
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          backupPsPath,
        ],
        {
          cwd: repoRoot,
          encoding: "utf8",
          timeout: PROCESS_TIMEOUT_MS,
          env: environment,
        },
      );

      expect(result.status).toBe(0);
      const files = readdirSync(backupDirectory);
      expect(files).toHaveLength(1);
      const content = readFileSync(join(backupDirectory, files[0]!), "utf8");
      expect(content).toContain("password=secret-from-environment");
    },
  );

  definePowerShellTest(
    "removes partial output and exits nonzero on dump failure",
    () => {
      const stubDirectory = createTempDirectory();
      const backupDirectory = createTempDirectory();
      writePowerShellPgDumpStub(stubDirectory);
      const environment = withPath(
        withoutPasswordEnvironment(process.env),
        stubDirectory,
      );
      environment.PGPASSWORD = "secret-from-env";
      environment.FAKE_PG_DUMP_FAIL = "1";

      const result = spawnSync(
        powerShellPath!,
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          backupPsPath,
          "-BackupDir",
          backupDirectory,
        ],
        {
          cwd: repoRoot,
          encoding: "utf8",
          timeout: PROCESS_TIMEOUT_MS,
          env: environment,
        },
      );

      expect(result.status).not.toBe(0);
      expect(`${result.stdout}${result.stderr}`).toContain(
        "pg_dump failed with exit code 1",
      );
      expect(readdirSync(backupDirectory)).toEqual([]);
    },
  );
});
