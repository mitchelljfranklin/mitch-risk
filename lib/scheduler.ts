import {
  runScheduledJobs,
  type ScheduledJobsResult,
} from "@/lib/cron/run-jobs";
import {
  releaseSchedulerLease,
  renewSchedulerLease,
  SCHEDULER_LEASE_RENEW_MS,
  tryAcquireSchedulerLease,
} from "@/lib/cron/scheduler-lock";
import { env } from "@/lib/env";
import { getCronSettings } from "@/lib/settings";

// How often the internal scheduler fires. Matches the documented external
// cron cadence; jobs are idempotent so a missed or repeated tick is safe.
const SCHEDULER_TICK_MS = 5 * 60 * 1000;

export type ScheduledRunResult = ScheduledJobsResult | null;

// Runs all scheduled jobs unless another run holds the database-backed
// scheduler lease (shared across processes, bundles, and instances). Returns
// null when skipped because another run holds the lease.
export async function runScheduledJobsOnce(): Promise<ScheduledRunResult> {
  const ownerToken = await tryAcquireSchedulerLease();
  if (!ownerToken) return null;

  const renewalTimer = setInterval(() => {
    void renewSchedulerLease(ownerToken)
      .then((renewed) => {
        if (!renewed) {
          console.error(
            "[scheduler] lease renewal lost; another run may have taken over",
          );
        }
      })
      .catch((error: unknown) => {
        console.error(
          "[scheduler] lease renewal failed:",
          error instanceof Error ? error.message : String(error),
        );
      });
  }, SCHEDULER_LEASE_RENEW_MS);
  renewalTimer.unref();

  try {
    return await runScheduledJobs();
  } finally {
    clearInterval(renewalTimer);
    try {
      await releaseSchedulerLease(ownerToken);
    } catch (error: unknown) {
      console.error(
        "[scheduler] failed to release lease:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}

function summariseRun(result: ScheduledJobsResult): string {
  const parts = [
    `reminders=${result.reminders}`,
    `escalations=${result.escalations}`,
    `recurrences=${result.recurrences}`,
    `expiryNotices=${result.expiryNotices}`,
  ];
  if (result.boardPacks !== undefined) {
    parts.push(`boardPacks=${result.boardPacks}`);
  }
  if (result.pruned !== undefined) parts.push(`auditPruned=${result.pruned}`);
  if (result.prunedEmails !== undefined) {
    parts.push(`emailsPruned=${result.prunedEmails}`);
  }
  if (result.prunedFiles !== undefined) {
    parts.push(`filesPruned=${result.prunedFiles}`);
  }
  if (result.updateChecked) parts.push("updatesChecked=1");
  return parts.join(" ");
}

async function tick(): Promise<void> {
  try {
    const cronSettings = await getCronSettings();
    if (!cronSettings.internalSchedulerEnabled) return;

    const result = await runScheduledJobsOnce();
    if (!result) return;

    console.log(`[scheduler] run complete: ${summariseRun(result)}`);
  } catch (error) {
    // Expected during startup when the database is not reachable yet
    // (docker compose starts Postgres in parallel); retried next tick.
    console.error(
      "[scheduler] tick failed:",
      error instanceof Error ? error.message : String(error),
    );
  }
}

declare global {
  var __mitchRiskSchedulerTimer: ReturnType<typeof setInterval> | undefined;
}

export function startScheduler(options?: { tickMs?: number }): void {
  if (!env.SCHEDULER_ENABLED) return;
  if (globalThis.__mitchRiskSchedulerTimer) return;
  globalThis.__mitchRiskSchedulerTimer = setInterval(
    () => void tick(),
    options?.tickMs ?? SCHEDULER_TICK_MS,
  );
}

export function stopScheduler(): void {
  if (!globalThis.__mitchRiskSchedulerTimer) return;
  clearInterval(globalThis.__mitchRiskSchedulerTimer);
  globalThis.__mitchRiskSchedulerTimer = undefined;
}
