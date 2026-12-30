import { afterEach, describe, expect, it, vi } from "vitest";

import {
  peekRateLimit,
  rateLimit,
  rateLimitWithRetryAfter,
  resetRateLimitStore,
  getRateLimitStoreSize,
} from "@/lib/rate-limit";

describe("rate limiter", () => {
  afterEach(() => {
    resetRateLimitStore();
    vi.useRealTimers();
  });

  it("allows requests up to the limit", () => {
    for (let i = 0; i < 5; i++) {
      expect(rateLimit("test", "key1", 5)).toBe(true);
    }
  });

  it("blocks requests after the limit is reached", () => {
    for (let i = 0; i < 3; i++) {
      rateLimit("test", "key2", 3);
    }
    expect(rateLimit("test", "key2", 3)).toBe(false);
  });

  it("resets per namespace and identifier independently", () => {
    for (let i = 0; i < 3; i++) {
      rateLimit("ns", "a", 3);
    }
    expect(rateLimit("ns", "a", 3)).toBe(false);
    expect(rateLimit("ns", "b", 3)).toBe(true);
  });

  it("resetRateLimitStore clears all entries", () => {
    for (let i = 0; i < 3; i++) {
      rateLimit("test", "key3", 3);
    }
    expect(rateLimit("test", "key3", 3)).toBe(false);
    resetRateLimitStore();
    expect(rateLimit("test", "key3", 3)).toBe(true);
  });

  it("evicts expired entries during the periodic sweep", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    rateLimit("sweep", "old", 3);
    expect(getRateLimitStoreSize()).toBe(1);

    vi.setSystemTime(new Date("2026-01-01T00:02:00Z"));
    rateLimit("sweep", "fresh", 3);
    expect(getRateLimitStoreSize()).toBe(1);
  });

  it("expired windows reset the counter for the same identifier", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    for (let i = 0; i < 3; i++) {
      rateLimit("window", "id", 3);
    }
    expect(rateLimit("window", "id", 3)).toBe(false);

    vi.setSystemTime(new Date("2026-01-01T00:01:30Z"));
    expect(rateLimit("window", "id", 3)).toBe(true);
  });

  it("evicts the oldest key instead of failing closed at the namespace cap", () => {
    for (let index = 0; index <= 5000; index++) {
      expect(rateLimit("cap", `key-${index}`, 1)).toBe(true);
    }
    expect(getRateLimitStoreSize()).toBeLessThanOrEqual(5000);
    expect(rateLimit("cap", "new-key", 1)).toBe(true);
  });

  it("preserves blocked buckets while non-blocked buckets can be evicted", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    expect(rateLimit("priority", "locked", 2)).toBe(true);
    expect(rateLimit("priority", "locked", 2)).toBe(true);
    expect(rateLimit("priority", "locked", 2)).toBe(false);

    vi.setSystemTime(new Date("2026-01-01T00:00:01Z"));
    for (let index = 0; index < 4999; index++) {
      expect(rateLimit("priority", `key-${index}`, 10)).toBe(true);
    }
    vi.setSystemTime(new Date("2026-01-01T00:00:02Z"));
    expect(rateLimit("priority", "new-key", 10)).toBe(true);

    expect(peekRateLimit("priority", "locked", 2).allowed).toBe(false);
    expect(getRateLimitStoreSize()).toBe(5000);
    expect(rateLimit("priority", "key-0", 1)).toBe(true);
  });

  it("evicts the least recently used blocked bucket when every bucket is blocked", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    for (let index = 0; index < 5000; index++) {
      rateLimit("lru", `key-${index}`, 1);
    }
    vi.setSystemTime(new Date("2026-01-01T00:00:01Z"));
    expect(rateLimit("lru", "key-0", 1)).toBe(false);
    vi.setSystemTime(new Date("2026-01-01T00:00:02Z"));
    expect(rateLimit("lru", "new-key", 1)).toBe(true);

    expect(peekRateLimit("lru", "key-0", 1).allowed).toBe(false);
    expect(peekRateLimit("lru", "key-1", 1).allowed).toBe(true);
  });

  it("peeks at a bucket without consuming it", () => {
    expect(peekRateLimit("peek", "id", 1)).toMatchObject({ allowed: true });
    expect(rateLimitWithRetryAfter("peek", "id", 1)).toMatchObject({
      allowed: true,
    });
    expect(peekRateLimit("peek", "id", 1)).toMatchObject({ allowed: false });
    expect(peekRateLimit("peek", "id", 1)).toMatchObject({ allowed: false });
  });

  it("reports remaining retry-after seconds for rate-limited callers", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    expect(rateLimitWithRetryAfter("retry", "id", 1)).toEqual({
      allowed: true,
      retryAfterSeconds: 60,
    });

    vi.setSystemTime(new Date("2026-01-01T00:00:45Z"));
    expect(rateLimitWithRetryAfter("retry", "id", 1)).toEqual({
      allowed: false,
      retryAfterSeconds: 15,
    });
  });
});
