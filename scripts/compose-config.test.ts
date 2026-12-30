import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

function renderComposeConfig(
  composeFile: string,
  overrides: Record<string, string>,
  omittedKeys: string[] = [],
  environmentFile?: string,
) {
  const tempDirectory = mkdtempSync(join(tmpdir(), "mitch-risk-compose-"));
  tempDirectories.push(tempDirectory);
  const emptyEnvironmentFile = join(tempDirectory, "empty.env");
  writeFileSync(emptyEnvironmentFile, "");

  const baseEnvironment = withoutKeys(process.env, [
    "SKIP_SEED",
    "CLIENT_IP_HEADER",
    "TRUSTED_PROXY_COUNT",
    "AUTH_URL",
    ...omittedKeys,
  ]);
  const environment = withoutKeys(
    {
      ...baseEnvironment,
      APP_URL: "https://risk.example.test",
      POSTGRES_USER: "mitch",
      POSTGRES_PASSWORD: "compose-test-password",
      POSTGRES_DB: "mitch_risk",
      DATABASE_URL:
        "postgresql://mitch:compose-test-password@localhost:5432/mitch_risk?schema=public",
      AUTH_SECRET: "a".repeat(32),
      APP_ENCRYPTION_KEY: "b".repeat(32),
      CRON_SECRET: "c".repeat(32),
      ...overrides,
    },
    omittedKeys,
  );

  return spawnSync(
    "docker",
    [
      "compose",
      "--env-file",
      environmentFile ?? emptyEnvironmentFile,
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
}

function renderComposeEnvironment(
  composeFile: string,
  overrides: Record<string, string>,
): Record<string, string | null> {
  const result = renderComposeConfig(composeFile, overrides);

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
          AUTH_MICROSOFT_ENTRA_ID_ISSUER:
            "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0",
        });

        expect(appEnvironment.SKIP_SEED).toBe("true");
        expect(appEnvironment.CLIENT_IP_HEADER).toBe("cf-connecting-ip");
        expect(appEnvironment.AUTH_URL).toBe("https://auth.example.test");
        expect(appEnvironment.AUTH_MICROSOFT_ENTRA_ID_ISSUER).toBe(
          "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0",
        );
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
        expect(appEnvironment.AUTH_MICROSOFT_ENTRA_ID_ISSUER).toBe("");
      }
    },
  );

  testWithDockerCompose(
    "defaults TRUSTED_PROXY_COUNT to one proxy hop and honors an explicit override",
    () => {
      for (const composeFile of composeFiles) {
        const defaultEnvironment = renderComposeEnvironment(composeFile, {});
        expect(defaultEnvironment.TRUSTED_PROXY_COUNT, composeFile).toBe("1");

        const overriddenEnvironment = renderComposeEnvironment(composeFile, {
          TRUSTED_PROXY_COUNT: "2",
        });
        expect(overriddenEnvironment.TRUSTED_PROXY_COUNT, composeFile).toBe(
          "2",
        );
      }
    },
  );

  testWithDockerCompose(
    "supports an explicit DATABASE_URL override with percent-encoded credentials",
    () => {
      const explicitUrl =
        "postgresql://mitch:p%40ss%3Aword@db:5432/mitch_risk?schema=public";
      for (const composeFile of composeFiles) {
        const appEnvironment = renderComposeEnvironment(composeFile, {
          POSTGRES_PASSWORD: "p@ss:word",
          DATABASE_URL: explicitUrl,
        });
        expect(appEnvironment.DATABASE_URL, composeFile).toBe(explicitUrl);
      }
    },
  );

  testWithDockerCompose(
    "constructs the default DATABASE_URL when DATABASE_URL is unset",
    () => {
      for (const composeFile of composeFiles.filter(
        (file) => file !== "docker-compose.external-db.yml",
      )) {
        const result = renderComposeConfig(composeFile, {}, ["DATABASE_URL"]);
        expect(result.status, `${composeFile}: ${result.stderr}`).toBe(0);
        const rendered = JSON.parse(result.stdout) as {
          services?: {
            app?: { environment?: Record<string, string | null> };
          };
        };
        expect(
          rendered.services?.app?.environment?.DATABASE_URL,
          composeFile,
        ).toBe(
          "postgresql://mitch:compose-test-password@db:5432/mitch_risk?schema=public",
        );
      }
    },
  );

  testWithDockerCompose(
    ".env.example does not override Compose's db DATABASE_URL",
    () => {
      const exampleEnvironmentFile = resolve(repoRoot, ".env.example");
      const exampleContents = readFileSync(exampleEnvironmentFile, "utf8");
      expect(exampleContents).not.toMatch(/^DATABASE_URL=/m);

      for (const composeFile of composeFiles.filter(
        (file) => file !== "docker-compose.external-db.yml",
      )) {
        const result = renderComposeConfig(
          composeFile,
          {},
          ["DATABASE_URL"],
          exampleEnvironmentFile,
        );
        expect(result.status, `${composeFile}: ${result.stderr}`).toBe(0);
        const rendered = JSON.parse(result.stdout) as {
          services?: {
            app?: { environment?: Record<string, string | null> };
          };
        };
        expect(
          rendered.services?.app?.environment?.DATABASE_URL,
          composeFile,
        ).toBe(
          "postgresql://mitch:compose-test-password@db:5432/mitch_risk?schema=public",
        );
      }
    },
  );

  testWithDockerCompose("binds the app port to loopback only", () => {
    for (const composeFile of composeFiles) {
      const result = renderComposeConfig(composeFile, { APP_PORT: "4100" });
      expect(result.status, `${composeFile}: ${result.stderr}`).toBe(0);
      const rendered = JSON.parse(result.stdout) as {
        services?: {
          app?: { ports?: { host_ip?: string; published?: string }[] };
        };
      };
      const ports = rendered.services?.app?.ports ?? [];
      expect(ports.length, composeFile).toBeGreaterThan(0);
      for (const port of ports) {
        expect(port.host_ip, composeFile).toBe("127.0.0.1");
      }
      if (
        composeFile === "docker-compose.pull.yml" ||
        composeFile === "docker-compose.external-db.yml"
      ) {
        expect(ports[0]?.published, composeFile).toBe("4100");
      }
    }
  });

  it("documents the shared Compose project network for the standalone database option", () => {
    const dockerGuide = readFileSync(
      resolve(repoRoot, "docs/deployment/docker.md"),
      "utf8",
    );
    const optionBStart = dockerGuide.indexOf(
      "### Option B: Standalone Postgres container",
    );
    const optionCStart = dockerGuide.indexOf("### Option C: Manual DB setup");
    expect(optionBStart).toBeGreaterThan(-1);
    expect(optionCStart).toBeGreaterThan(optionBStart);
    const optionBGuide = dockerGuide.slice(optionBStart, optionCStart);

    expect(optionBGuide).toContain(
      "docker compose -p mitch-risk -f docker-compose.db-only.yml up -d",
    );
    expect(optionBGuide).toContain(
      "docker compose -p mitch-risk -f docker-compose.external-db.yml up -d",
    );
    expect(optionBGuide).toContain("@db:5432/mitch_risk");
    expect(optionBGuide).not.toContain("@localhost:5432/mitch_risk");
  });

  testWithDockerCompose(
    "refuses to render when required secrets are missing",
    () => {
      const secretKeys = ["AUTH_SECRET", "APP_ENCRYPTION_KEY", "CRON_SECRET"];
      for (const composeFile of composeFiles) {
        for (const secretKey of secretKeys) {
          const result = renderComposeConfig(composeFile, {}, [secretKey]);
          expect(result.status, `${composeFile} without ${secretKey}`).not.toBe(
            0,
          );
        }
      }
      for (const composeFile of composeFiles.filter(
        (file) => file !== "docker-compose.external-db.yml",
      )) {
        const result = renderComposeConfig(composeFile, {}, [
          "POSTGRES_PASSWORD",
        ]);
        expect(
          result.status,
          `${composeFile} without POSTGRES_PASSWORD`,
        ).not.toBe(0);
      }
      const missingDatabaseUrl = renderComposeConfig(
        "docker-compose.external-db.yml",
        {},
        ["DATABASE_URL"],
      );
      expect(missingDatabaseUrl.status).not.toBe(0);
      const missingAppUrl = renderComposeConfig(
        "docker-compose.portainer.yml",
        {},
        ["APP_URL"],
      );
      expect(missingAppUrl.status).not.toBe(0);
    },
  );
});
