// Ad-hoc deployment verification for the two manual regression items that
// cannot live inside the Playwright suite:
//
//   1. docker compose refuses to start without CRON_SECRET (and starts with
//      a valid one) - guards the >=32-char production rule at compose time.
//   2. The cron calendar-day windows are UTC-canonical even when the machine
//      runs far from UTC, by re-running the cron window unit tests under a
//      shifted TZ.
//
// Usage:  node scripts/verify-deployment.mjs
// Skips gracefully (exit 0) when Docker is unavailable, so it can be run
// anywhere; the TZ probe always executes.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const TZ_PROBE_DATABASE_URL =
  "postgresql://mitch:mitch@localhost:5432/mitch_risk_test?schema=public";
const TZ_PROBE_AUTH_SECRET =
  "verify-deployment-tz-probe-auth-secret-0123456789";
const TZ_PROBE_ENCRYPTION_KEY =
  "verify-deployment-tz-probe-encryption-0123456789";
const TZ_PROBE_CRON_SECRET =
  "verify-deployment-tz-probe-cron-secret-0123456789";
const TZ_PROBE_APP_URL = "http://localhost:3000";

let failures = 0;

function composeAvailable() {
  try {
    execFileSync("docker", ["compose", "version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function checkComposeCronGuard() {
  if (!composeAvailable()) {
    console.log("[skip] docker compose not available on this machine");
    return;
  }

  const envDir = mkdtempSync(join(tmpdir(), "mitch-risk-verify-"));
  const envFile = join(envDir, ".env");
  writeFileSync(envFile, "", "utf8");
  const composeArgs = [
    "compose",
    "--env-file",
    envFile,
    "-f",
    "docker-compose.yml",
    "config",
  ];
  const baseEnv = {
    ...process.env,
    POSTGRES_PASSWORD: "verify-deployment-postgres-password",
    AUTH_SECRET: "verify-deployment-auth-secret-0123456789abcdef",
    APP_ENCRYPTION_KEY: "verify-deployment-encryption-0123456789abcdef",
  };

  try {
    // 1. Without CRON_SECRET the stack must refuse to even render its config.
    const without = spawnSync("docker", composeArgs, {
      encoding: "utf8",
      env: {
        ...baseEnv,
        CRON_SECRET: "",
      },
    });
    if (without.status !== 0 && /CRON_SECRET/.test(without.stderr)) {
      console.log("[pass] compose refuses to start without CRON_SECRET");
    } else {
      failures++;
      console.error(
        "[fail] compose did not enforce the CRON_SECRET requirement",
        without.stderr.slice(0, 200),
      );
    }

    // 2. A short secret still renders compose config - the >=32 rule is
    //    enforced by the app at boot (lib/env.ts), not by compose. Assert the
    //    pass-through so operators can see exactly what the container gets.
    const short = spawnSync("docker", composeArgs, {
      encoding: "utf8",
      env: {
        ...baseEnv,
        CRON_SECRET: "short-secret",
      },
    });
    const shortRender = /CRON_SECRET:\s*short-secret/.test(
      short.stdout + short.stderr,
    );
    if (short.status === 0 && shortRender) {
      console.log(
        "[pass] compose passes CRON_SECRET through; app boot enforces length",
      );
    } else {
      failures++;
      console.error(
        "[fail] compose did not pass the configured CRON_SECRET through",
        (short.stdout + short.stderr).slice(0, 300),
      );
    }

    // 3. With a valid secret the config renders.
    const valid = spawnSync("docker", composeArgs, {
      encoding: "utf8",
      env: {
        ...baseEnv,
        CRON_SECRET: "verify-deployment-cron-secret-0123456789abcdef",
      },
    });
    if (valid.status === 0) {
      console.log("[pass] compose config renders with a valid CRON_SECRET");
    } else {
      failures++;
      console.error(
        "[fail] compose config failed despite a valid secret",
        valid.stderr.slice(0, 200),
      );
    }
  } finally {
    rmSync(envDir, { recursive: true, force: true });
  }
}

const TZ_PROBE_DROPPED_ENV_KEYS = [
  "ALLOW_TESTS_ON_THIS_DB",
  "APP_ENCRYPTION_KEY",
  "APP_URL",
  "AUTH_MICROSOFT_ENTRA_ID_ISSUER",
  "AUTH_SECRET",
  "AUTH_URL",
  "CRON_SECRET",
  "DATABASE_URL",
  "NODE_ENV",
  "POSTGRES_PASSWORD",
  "SMTP_HOST",
  "SMTP_PASSWORD",
  "SMTP_PORT",
  "SMTP_USER",
  "TEST_DATABASE_URL",
  "TZ",
  "VITEST_SKIP_DOTENV",
];

export function buildTzProbeEnv(baseEnv = process.env) {
  const env = { ...baseEnv };
  for (const key of TZ_PROBE_DROPPED_ENV_KEYS) {
    delete env[key];
  }
  return {
    ...env,
    NODE_ENV: "test",
    TZ: "America/New_York",
    DATABASE_URL: TZ_PROBE_DATABASE_URL,
    TEST_DATABASE_URL: TZ_PROBE_DATABASE_URL,
    AUTH_SECRET: TZ_PROBE_AUTH_SECRET,
    APP_ENCRYPTION_KEY: TZ_PROBE_ENCRYPTION_KEY,
    CRON_SECRET: TZ_PROBE_CRON_SECRET,
    APP_URL: TZ_PROBE_APP_URL,
    VITEST_SKIP_DOTENV: "1",
  };
}

function checkUtcWindowsUnderShiftedTz() {
  const result = spawnSync(
    "npx",
    ["vitest", "run", "lib/cron/run-jobs.windows.test.ts"],
    {
      encoding: "utf8",
      shell: process.platform === "win32",
      env: buildTzProbeEnv(process.env),
    },
  );
  if (result.status === 0) {
    console.log(
      "[pass] cron calendar-day windows hold under TZ=America/New_York",
    );
  } else {
    failures++;
    console.error(
      "[fail] cron window tests failed under a shifted timezone",
      result.stdout.slice(-400),
    );
  }
}

function main() {
  console.log("== deployment verification ==");
  checkComposeCronGuard();
  checkUtcWindowsUnderShiftedTz();

  if (failures > 0) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall checks passed");
}

const isDirectRun =
  process.argv[1] !== undefined &&
  pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectRun) {
  main();
}
