import { describe, expect, it } from "vitest";

import {
  deriveAuthUrl,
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
