import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runScheduledJobsMock = vi.fn();
const getCronSettingsMock = vi.fn();
const tryAcquireSchedulerLeaseMock = vi.fn();
const renewSchedulerLeaseMock = vi.fn();
const releaseSchedulerLeaseMock = vi.fn();
const mockEnv = vi.hoisted(() => ({ SCHEDULER_ENABLED: true }));

vi.mock("@/lib/env", () => ({ env: mockEnv }));

vi.mock("@/lib/cron/run-jobs", () => ({
  runScheduledJobs: (...args: unknown[]) => runScheduledJobsMock(...args),
}));

vi.mock("@/lib/cron/scheduler-lock", () => ({
  tryAcquireSchedulerLease: (...args: unknown[]) =>
    tryAcquireSchedulerLeaseMock(...args),
  renewSchedulerLease: (...args: unknown[]) => renewSchedulerLeaseMock(...args),
  releaseSchedulerLease: (...args: unknown[]) =>
    releaseSchedulerLeaseMock(...args),
  SCHEDULER_LEASE_RENEW_MS: 2 * 60 * 1000,
}));

vi.mock("@/lib/settings", () => ({
  getCronSettings: (...args: unknown[]) => getCronSettingsMock(...args),
}));

import {
  runScheduledJobsOnce,
  startScheduler,
  stopScheduler,
} from "@/lib/scheduler";

const SAMPLE_RESULT = {
  reminders: 2,
  escalations: 1,
  recurrences: 0,
  expiryNotices: 3,
};

let activeLeaseToken: string | null = null;
let leaseSequence = 0;

function resetLeaseMock(): void {
  activeLeaseToken = null;
  leaseSequence = 0;
  tryAcquireSchedulerLeaseMock.mockReset();
  renewSchedulerLeaseMock.mockReset();
  releaseSchedulerLeaseMock.mockReset();
  tryAcquireSchedulerLeaseMock.mockImplementation(async () => {
    if (activeLeaseToken) return null;
    leaseSequence += 1;
    activeLeaseToken = `lease-${leaseSequence}`;
    return activeLeaseToken;
  });
  renewSchedulerLeaseMock.mockImplementation(
    async (token: string) => token === activeLeaseToken,
  );
  releaseSchedulerLeaseMock.mockImplementation(async (token: string) => {
    if (token === activeLeaseToken) {
      activeLeaseToken = null;
    }
  });
}

describe("runScheduledJobsOnce", () => {
  beforeEach(() => {
    runScheduledJobsMock.mockReset();
    getCronSettingsMock.mockReset();
    resetLeaseMock();
  });

  it("runs jobs and returns the result", async () => {
    runScheduledJobsMock.mockResolvedValue(SAMPLE_RESULT);

    const result = await runScheduledJobsOnce();

    expect(result).toEqual(SAMPLE_RESULT);
    expect(runScheduledJobsMock).toHaveBeenCalledTimes(1);
    expect(releaseSchedulerLeaseMock).toHaveBeenCalledWith("lease-1");
  });

  it("returns null while another run is in progress", async () => {
    let releaseFirstRun: (() => void) | undefined;
    const firstRunGate = new Promise<void>((resolve) => {
      releaseFirstRun = resolve;
    });
    runScheduledJobsMock.mockImplementationOnce(async () => {
      await firstRunGate;
      return SAMPLE_RESULT;
    });

    const firstRun = runScheduledJobsOnce();
    const overlappingRun = await runScheduledJobsOnce();

    expect(overlappingRun).toBeNull();

    releaseFirstRun!();
    await expect(firstRun).resolves.toEqual(SAMPLE_RESULT);
  });

  it("releases the lock so a later run can start", async () => {
    runScheduledJobsMock.mockResolvedValue(SAMPLE_RESULT);

    await runScheduledJobsOnce();
    const secondRun = await runScheduledJobsOnce();

    expect(secondRun).toEqual(SAMPLE_RESULT);
    expect(runScheduledJobsMock).toHaveBeenCalledTimes(2);
    expect(releaseSchedulerLeaseMock).toHaveBeenNthCalledWith(1, "lease-1");
    expect(releaseSchedulerLeaseMock).toHaveBeenNthCalledWith(2, "lease-2");
  });

  it("releases the lock when the job run throws", async () => {
    runScheduledJobsMock.mockResolvedValue(SAMPLE_RESULT);
    runScheduledJobsMock.mockRejectedValueOnce(new Error("job failed"));

    await expect(runScheduledJobsOnce()).rejects.toThrow("job failed");
    expect(activeLeaseToken).toBeNull();
    await expect(runScheduledJobsOnce()).resolves.toEqual(SAMPLE_RESULT);
    expect(runScheduledJobsMock).toHaveBeenCalledTimes(2);
  });

  it("renews the lease while jobs are still running", async () => {
    vi.useFakeTimers();
    try {
      let finishRun: ((result: typeof SAMPLE_RESULT) => void) | undefined;
      runScheduledJobsMock.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishRun = resolve;
          }),
      );

      const run = runScheduledJobsOnce();
      await vi.advanceTimersByTimeAsync(0);
      expect(tryAcquireSchedulerLeaseMock).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
      expect(renewSchedulerLeaseMock).toHaveBeenCalledWith("lease-1");

      finishRun!(SAMPLE_RESULT);
      await expect(run).resolves.toEqual(SAMPLE_RESULT);
      expect(releaseSchedulerLeaseMock).toHaveBeenCalledWith("lease-1");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("scheduler lifecycle", () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    runScheduledJobsMock.mockReset();
    getCronSettingsMock.mockReset();
    resetLeaseMock();
    mockEnv.SCHEDULER_ENABLED = true;
    vi.useFakeTimers();
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    stopScheduler();
    vi.useRealTimers();
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it("runs a tick when enabled", async () => {
    getCronSettingsMock.mockResolvedValue({ internalSchedulerEnabled: true });
    runScheduledJobsMock.mockResolvedValue(SAMPLE_RESULT);

    startScheduler({ tickMs: 1000 });
    await vi.advanceTimersByTimeAsync(1000);

    expect(runScheduledJobsMock).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("reminders=2"));
  });

  it("skips ticks when the internal scheduler is disabled", async () => {
    getCronSettingsMock.mockResolvedValue({ internalSchedulerEnabled: false });

    startScheduler({ tickMs: 1000 });
    await vi.advanceTimersByTimeAsync(5000);

    expect(getCronSettingsMock).toHaveBeenCalled();
    expect(runScheduledJobsMock).not.toHaveBeenCalled();
  });

  it("does not start on an instance with SCHEDULER_ENABLED=false", async () => {
    mockEnv.SCHEDULER_ENABLED = false;
    getCronSettingsMock.mockResolvedValue({ internalSchedulerEnabled: true });
    runScheduledJobsMock.mockResolvedValue(SAMPLE_RESULT);

    startScheduler({ tickMs: 1000 });
    await vi.advanceTimersByTimeAsync(5000);

    expect(globalThis.__mitchRiskSchedulerTimer).toBeUndefined();
    expect(getCronSettingsMock).not.toHaveBeenCalled();
    expect(runScheduledJobsMock).not.toHaveBeenCalled();
  });

  it("does not start a second timer when already running", async () => {
    getCronSettingsMock.mockResolvedValue({ internalSchedulerEnabled: true });
    runScheduledJobsMock.mockResolvedValue(SAMPLE_RESULT);

    startScheduler({ tickMs: 1000 });
    startScheduler({ tickMs: 1000 });
    await vi.advanceTimersByTimeAsync(1000);

    expect(runScheduledJobsMock).toHaveBeenCalledTimes(1);
  });

  it("stops ticking after stopScheduler", async () => {
    getCronSettingsMock.mockResolvedValue({ internalSchedulerEnabled: true });
    runScheduledJobsMock.mockResolvedValue(SAMPLE_RESULT);

    startScheduler({ tickMs: 1000 });
    await vi.advanceTimersByTimeAsync(1000);
    stopScheduler();
    await vi.advanceTimersByTimeAsync(5000);

    expect(runScheduledJobsMock).toHaveBeenCalledTimes(1);
  });

  it("logs tick failures instead of throwing", async () => {
    getCronSettingsMock.mockRejectedValue(new Error("database not ready yet"));

    startScheduler({ tickMs: 1000 });
    await vi.advanceTimersByTimeAsync(1000);

    expect(errorSpy).toHaveBeenCalledWith(
      "[scheduler] tick failed:",
      "database not ready yet",
    );
    expect(runScheduledJobsMock).not.toHaveBeenCalled();
  });
});
