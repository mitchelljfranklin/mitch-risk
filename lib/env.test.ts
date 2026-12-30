import { describe, expect, it } from "vitest";

import {
  deriveAuthUrl,
  environmentSchema,
  isTrustedProxyConfigured,
  resolveAuthUrl,
} from "@/lib/env";

describe("deriveAuthUrl", () => {
  it("falls back to APP_URL when AUTH_URL is unset", () => {
    expect(deriveAuthUrl(undefined, "https://risk.example.com")).toBe(
      "https://risk.example.com",
    );
  });

  it("falls back to APP_URL when AUTH_URL is empty or whitespace", () => {
    expect(deriveAuthUrl("", "https://risk.example.com")).toBe(
      "https://risk.example.com",
    );
    expect(deriveAuthUrl("   ", "https://risk.example.com")).toBe(
      "https://risk.example.com",
    );
  });

  it("keeps an explicit AUTH_URL and trims it", () => {
    expect(
      deriveAuthUrl("https://auth.example.com", "https://risk.example.com"),
    ).toBe("https://auth.example.com");
    expect(
      deriveAuthUrl("  https://auth.example.com  ", "https://risk.example.com"),
    ).toBe("https://auth.example.com");
  });
});

describe("resolveAuthUrl", () => {
  it("derives AUTH_URL from APP_URL in production when unset", () => {
    expect(
      resolveAuthUrl({
        nodeEnv: "production",
        existingAuthUrl: undefined,
        appUrl: "https://risk.example.com",
      }),
    ).toBe("https://risk.example.com");
  });

  it("keeps an explicit AUTH_URL in production", () => {
    expect(
      resolveAuthUrl({
        nodeEnv: "production",
        existingAuthUrl: " https://auth.example.com ",
        appUrl: "https://risk.example.com",
      }),
    ).toBe("https://auth.example.com");
  });

  it("leaves AUTH_URL unset in development even with a non-local APP_URL", () => {
    expect(
      resolveAuthUrl({
        nodeEnv: "development",
        existingAuthUrl: undefined,
        appUrl: "https://risk.example.com",
      }),
    ).toBeUndefined();
  });

  it("treats empty or whitespace AUTH_URL as unset in development", () => {
    expect(
      resolveAuthUrl({
        nodeEnv: "development",
        existingAuthUrl: "   ",
        appUrl: "https://risk.example.com",
      }),
    ).toBeUndefined();
  });

  it("keeps an explicit AUTH_URL in development", () => {
    expect(
      resolveAuthUrl({
        nodeEnv: "development",
        existingAuthUrl: " http://localhost:4000 ",
        appUrl: "https://risk.example.com",
      }),
    ).toBe("http://localhost:4000");
  });
});

describe("environmentSchema", () => {
  const baseEnvironment = {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/mitch_risk_test",
    AUTH_SECRET: "a".repeat(32),
    APP_ENCRYPTION_KEY: "b".repeat(32),
  };

  it("treats an empty CLIENT_IP_HEADER from Compose as unset", () => {
    const parsed = environmentSchema.safeParse({
      ...baseEnvironment,
      CLIENT_IP_HEADER: "",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.CLIENT_IP_HEADER).toBeUndefined();
    }
  });

  it("defaults SCHEDULER_ENABLED to true and parses explicit false values", () => {
    const defaulted = environmentSchema.safeParse(baseEnvironment);
    expect(defaulted.success).toBe(true);
    if (defaulted.success) {
      expect(defaulted.data.SCHEDULER_ENABLED).toBe(true);
    }

    const blank = environmentSchema.safeParse({
      ...baseEnvironment,
      SCHEDULER_ENABLED: "",
    });
    expect(blank.success).toBe(true);
    if (blank.success) {
      expect(blank.data.SCHEDULER_ENABLED).toBe(true);
    }

    for (const disabledValue of ["false", " FALSE ", "0", "no", "off"]) {
      const parsed = environmentSchema.safeParse({
        ...baseEnvironment,
        SCHEDULER_ENABLED: disabledValue,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.SCHEDULER_ENABLED).toBe(false);
      }
    }

    for (const enabledValue of ["true", " TRUE ", "1", "yes", "on"]) {
      const parsed = environmentSchema.safeParse({
        ...baseEnvironment,
        SCHEDULER_ENABLED: enabledValue,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.SCHEDULER_ENABLED).toBe(true);
      }
    }

    const invalid = environmentSchema.safeParse({
      ...baseEnvironment,
      SCHEDULER_ENABLED: "maybe",
    });
    expect(invalid.success).toBe(false);
  });

  it("treats an empty CRON_SECRET as unset outside production and rejects it in production", () => {
    const empty = environmentSchema.safeParse({
      ...baseEnvironment,
      CRON_SECRET: "",
    });
    expect(empty.success).toBe(true);
    if (empty.success) {
      expect(empty.data.CRON_SECRET).toBeUndefined();
    }

    const whitespace = environmentSchema.safeParse({
      ...baseEnvironment,
      CRON_SECRET: "   ",
    });
    expect(whitespace.success).toBe(true);
    if (whitespace.success) {
      expect(whitespace.data.CRON_SECRET).toBeUndefined();
    }

    const trimmed = environmentSchema.safeParse({
      ...baseEnvironment,
      CRON_SECRET: "  cron-secret-value  ",
    });
    expect(trimmed.success).toBe(true);
    if (trimmed.success) {
      expect(trimmed.data.CRON_SECRET).toBe("cron-secret-value");
    }

    const production = environmentSchema.safeParse({
      ...baseEnvironment,
      NODE_ENV: "production",
      CRON_SECRET: "",
    });
    expect(production.success).toBe(false);
  });

  it("treats a whitespace-only CLIENT_IP_HEADER as unset and trims a value", () => {
    const blank = environmentSchema.safeParse({
      ...baseEnvironment,
      CLIENT_IP_HEADER: "   ",
    });
    expect(blank.success).toBe(true);
    if (blank.success) {
      expect(blank.data.CLIENT_IP_HEADER).toBeUndefined();
    }

    const configured = environmentSchema.safeParse({
      ...baseEnvironment,
      CLIENT_IP_HEADER: " cf-connecting-ip ",
    });
    expect(configured.success).toBe(true);
    if (configured.success) {
      expect(configured.data.CLIENT_IP_HEADER).toBe("cf-connecting-ip");
    }
  });
});

describe("isTrustedProxyConfigured", () => {
  it("is false when neither a proxy hop count nor a client-IP header is set", () => {
    expect(isTrustedProxyConfigured({ TRUSTED_PROXY_COUNT: 0 })).toBe(false);
  });

  it("is true with a positive proxy hop count", () => {
    expect(isTrustedProxyConfigured({ TRUSTED_PROXY_COUNT: 1 })).toBe(true);
  });

  it("is true with a dedicated client-IP header", () => {
    expect(
      isTrustedProxyConfigured({
        TRUSTED_PROXY_COUNT: 0,
        CLIENT_IP_HEADER: "cf-connecting-ip",
      }),
    ).toBe(true);
  });
});
