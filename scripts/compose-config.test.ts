import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const composeFiles = [
  "docker-compose.yml",
  "docker-compose.pull.yml",
  "docker-compose.external-db.yml",
  "docker-compose.portainer.yml",
];
const tempDirectories: string[] = [];

const dockerProbe = spawnSync("docker", ["compose", "version"], {
  encoding: "utf8",
});
const dockerComposeAvailable = !dockerProbe.error && dockerProbe.status === 0;
const testWithDockerCompose = dockerComposeAvailable ? it : it.skip;

afterEach(() => {
  for (const directory of tempDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function withoutKeys(
  environment: NodeJS.ProcessEnv,
  keys: string[],
): NodeJS.ProcessEnv {
  const updatedEnvironment = { ...environment };
  for (const key of Object.keys(updatedEnvironment)) {
    if (keys.includes(key.toUpperCase())) {
      delete updatedEnvironment[key];
    }
  }
  return updatedEnvironment;
}

function renderComposeEnvironment(
  composeFile: string,
  overrides: Record<string, string>,
): Record<string, string | null> {
  const tempDirectory = mkdtempSync(join(tmpdir(), "mitch-risk-compose-"));
  tempDirectories.push(tempDirectory);
  const emptyEnvironmentFile = join(tempDirectory, "empty.env");
  writeFileSync(emptyEnvironmentFile, "");

  const baseEnvironment = withoutKeys(process.env, [
    "SKIP_SEED",
    "CLIENT_IP_HEADER",
    "AUTH_URL",
  ]);
  const environment = {
    ...baseEnvironment,
    POSTGRES_USER: "mitch",
    POSTGRES_PASSWORD: "compose-test-password",
    POSTGRES_DB: "mitch_risk",
    DATABASE_URL:
      "postgresql://mitch:compose-test-password@localhost:5432/mitch_risk?schema=public",
    AUTH_SECRET: "a".repeat(32),
    APP_ENCRYPTION_KEY: "b".repeat(32),
    CRON_SECRET: "c".repeat(32),
    ...overrides,
  };

  const result = spawnSync(
    "docker",
    [
      "compose",
      "--env-file",
      emptyEnvironmentFile,
      "-f",
      composeFile,
      "config",
      "--format",
      "json",
    ],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: environment,
    },
  );

  expect(result.status, `${composeFile}: ${result.stderr}`).toBe(0);
  const rendered = JSON.parse(result.stdout) as {
    services?: {
      app?: { environment?: Record<string, string | null> };
    };
  };
  return rendered.services?.app?.environment ?? {};
}

describe("Docker Compose app environment passthrough", () => {
  for (const composeFile of composeFiles) {
    testWithDockerCompose(
      `${composeFile} passes SKIP_SEED, CLIENT_IP_HEADER, and AUTH_URL to the app container`,
      () => {
        const appEnvironment = renderComposeEnvironment(composeFile, {
          SKIP_SEED: "true",
          CLIENT_IP_HEADER: "cf-connecting-ip",
          AUTH_URL: "https://auth.example.test",
        });

        expect(appEnvironment.SKIP_SEED).toBe("true");
        expect(appEnvironment.CLIENT_IP_HEADER).toBe("cf-connecting-ip");
        expect(appEnvironment.AUTH_URL).toBe("https://auth.example.test");
      },
    );
  }

  testWithDockerCompose(
    "unset optional variables render as empty values instead of blocking startup",
    () => {
      for (const composeFile of composeFiles) {
        const appEnvironment = renderComposeEnvironment(composeFile, {});
        expect(appEnvironment.SKIP_SEED).toBe("");
        expect(appEnvironment.CLIENT_IP_HEADER).toBe("");
        expect(appEnvironment.AUTH_URL).toBe("");
      }
    },
  );
});
