import { describe, expect, it } from "vitest";

import { buildTzProbeEnv } from "./verify-deployment.mjs";

describe("verify-deployment TZ probe environment", () => {
  it("drops local secrets and pins synthetic test-only settings", () => {
    const env = buildTzProbeEnv({
      PATH: "/usr/bin",
      AUTH_SECRET: "real-auth-secret-0123456789abcdef",
      APP_ENCRYPTION_KEY: "real-encryption-key-0123456789abcdef",
      CRON_SECRET: "real-cron-secret-0123456789abcdef",
      DATABASE_URL: "postgresql://user:prod@db.example/prod",
      TEST_DATABASE_URL: "postgresql://user:prod@db.example/prod",
      ALLOW_TESTS_ON_THIS_DB: "1",
      POSTGRES_PASSWORD: "real-postgres-password",
      APP_URL: "https://risk.example.com",
      NODE_ENV: "production",
      TZ: "Europe/London",
      VITEST_SKIP_DOTENV: "0",
    });

    expect(env).toHaveProperty("PATH", "/usr/bin");
    expect(env.VITEST_SKIP_DOTENV).toBe("1");
    expect(env.NODE_ENV).toBe("test");
    expect(env.TZ).toBe("America/New_York");
    expect(env.DATABASE_URL).toBe(
      "postgresql://mitch:mitch@localhost:5432/mitch_risk_test?schema=public",
    );
    expect(env.TEST_DATABASE_URL).toBe(env.DATABASE_URL);
    expect(env.AUTH_SECRET).toContain("verify-deployment-tz-probe");
    expect(env.AUTH_SECRET).not.toContain("real-auth-secret");
    expect(env.APP_ENCRYPTION_KEY).toContain("verify-deployment-tz-probe");
    expect(env.CRON_SECRET).toContain("verify-deployment-tz-probe");
    expect(env.APP_URL).toBe("http://localhost:3000");
    expect(env).not.toHaveProperty("ALLOW_TESTS_ON_THIS_DB");
    expect(env).not.toHaveProperty("POSTGRES_PASSWORD");
  });
});
