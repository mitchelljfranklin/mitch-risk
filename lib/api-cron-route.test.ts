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
    expect(mocks.rateLimitWithRetryAfter).toHaveBeenCalledWith(
      "cron-secret-failure",
      "unknown",
      10,
    );
  });

  it("returns JSON 429 with Retry-After when failed attempts are rate limited", async () => {
    mocks.rateLimitWithRetryAfter.mockReturnValue({
      allowed: false,
      retryAfterSeconds: 23,
    });
    const response = await GET(
      new Request("http://localhost/api/cron/run", {
        headers: { "x-cron-secret": "wrong" },
      }),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("23");
    await expect(response.json()).resolves.toEqual({
      error: "Too many requests",
    });
  });

  it("does not block a valid secret when the failed-attempt bucket is exhausted", async () => {
    mocks.rateLimitWithRetryAfter.mockReturnValue({
      allowed: false,
      retryAfterSeconds: 23,
    });
    mocks.runScheduledJobsOnce.mockResolvedValueOnce({
      reminders: 0,
      escalations: 0,
      recurrences: 0,
      expiryNotices: 0,
    });
    const response = await GET(
      new Request("http://localhost/api/cron/run", {
        headers: { "x-cron-secret": "correct-cron-secret" },
      }),
    );
    expect(response.status).toBe(200);
    expect(mocks.rateLimitWithRetryAfter).not.toHaveBeenCalled();
    expect(mocks.runScheduledJobsOnce).toHaveBeenCalledTimes(1);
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

  it("returns per-job failures in the response when isolated jobs fail", async () => {
    mocks.runScheduledJobsOnce.mockResolvedValueOnce({
      reminders: 0,
      escalations: 0,
      recurrences: 0,
      expiryNotices: 0,
      failures: [{ job: "update check", message: "update check failed" }],
    });
    const response = await GET(
      new Request("http://localhost/api/cron/run", {
        headers: { "x-cron-secret": "correct-cron-secret" },
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      failures: [{ job: "update check", message: "update check failed" }],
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
