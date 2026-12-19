import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rateLimitWithRetryAfter: vi.fn(),
  runScheduledJobsOnce: vi.fn(),
}));

vi.mock("@/lib/env", () => ({
  env: { CRON_SECRET: "correct-cron-secret", TRUSTED_PROXY_COUNT: 0 },
}));
vi.mock("@/lib/rate-limit", () => ({
  rateLimitWithRetryAfter: mocks.rateLimitWithRetryAfter,
}));
vi.mock("@/lib/scheduler", () => ({
  runScheduledJobsOnce: mocks.runScheduledJobsOnce,
}));

import { GET } from "@/app/api/cron/run/route";

describe("GET /api/cron/run", () => {
  beforeEach(() => {
    mocks.rateLimitWithRetryAfter.mockReset();
    mocks.runScheduledJobsOnce.mockReset();
    mocks.rateLimitWithRetryAfter.mockReturnValue({
      allowed: true,
      retryAfterSeconds: 60,
    });
  });

  it("returns a JSON 401 for a missing or incorrect secret", async () => {
    const response = await GET(
      new Request("http://localhost/api/cron/run", {
        headers: { "x-cron-secret": "wrong" },
      }),
    );
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
  });

  it("returns JSON 429 with Retry-After when rate limited", async () => {
    mocks.rateLimitWithRetryAfter.mockReturnValue({
      allowed: false,
      retryAfterSeconds: 23,
    });
    const response = await GET(new Request("http://localhost/api/cron/run"));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("23");
    await expect(response.json()).resolves.toEqual({
      error: "Too many requests",
    });
  });

  it("returns JSON 409 when a run is already in progress", async () => {
    mocks.runScheduledJobsOnce.mockResolvedValueOnce(null);
    const response = await GET(
      new Request("http://localhost/api/cron/run", {
        headers: { "x-cron-secret": "correct-cron-secret" },
      }),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "A scheduled job run is already in progress",
    });
  });

  it("returns the job counters when the run succeeds", async () => {
    mocks.runScheduledJobsOnce.mockResolvedValueOnce({
      reminders: 2,
      escalations: 0,
      recurrences: 1,
      expiryNotices: 0,
    });
    const response = await GET(
      new Request("http://localhost/api/cron/run", {
        headers: { "x-cron-secret": "correct-cron-secret" },
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      reminders: 2,
      escalations: 0,
      recurrences: 1,
      expiryNotices: 0,
    });
  });
});
