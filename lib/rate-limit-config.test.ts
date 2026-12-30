import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clearRateLimitConfigCache,
  getCachedRateLimitConfig,
  rememberRateLimitConfig,
} from "@/lib/rate-limit-config";

describe("rate limit config cache", () => {
  afterEach(() => {
    clearRateLimitConfigCache();
    vi.useRealTimers();
  });

  it("returns the fallback until a value is remembered", () => {
    expect(getCachedRateLimitConfig("portalUploadsPerMin", 10)).toBe(10);
  });

  it("returns cached values until the TTL expires", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    rememberRateLimitConfig("portalUploadsPerMin", 25);

    expect(getCachedRateLimitConfig("portalUploadsPerMin", 10)).toBe(25);

    vi.advanceTimersByTime(30_001);
    expect(getCachedRateLimitConfig("portalUploadsPerMin", 10)).toBe(10);
  });

  it("clears all cached values", () => {
    rememberRateLimitConfig("portalUploadsPerMin", 40);
    rememberRateLimitConfig("trustDownloadsPerMin", 50);

    clearRateLimitConfigCache();

    expect(getCachedRateLimitConfig("portalUploadsPerMin", 10)).toBe(10);
    expect(getCachedRateLimitConfig("trustDownloadsPerMin", 30)).toBe(30);
  });
});
