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
// null when skipped because another run holds the lease. If the lease is lost
// or expires mid-run, remaining side-effecting jobs are aborted.
export async function runScheduledJobsOnce(): Promise<ScheduledRunResult> {
  const lease = await tryAcquireSchedulerLease();
  if (!lease) return null;
  const { ownerToken } = lease;

  let runActive = true;
  let leaseLost = false;
  let renewalInFlight = false;
  let leaseValidUntilMs = lease.expiresAt.getTime();
  const abortForLostLease = (message: string) => {
    if (leaseLost) return;
    leaseLost = true;
    console.error(message);
  };
  const shouldContinue = (): boolean => {
    if (leaseLost) return false;
    if (Date.now() >= leaseValidUntilMs) {
      abortForLostLease("[scheduler] lease expired; aborting remaining jobs");
      return false;
    }
    return true;
  };

  const renewalTimer = setInterval(() => {
    if (!runActive || leaseLost || renewalInFlight) return;
    renewalInFlight = true;
    void renewSchedulerLease(ownerToken)
      .then((expiresAt) => {
        if (!runActive) return;
        if (!expiresAt) {
          abortForLostLease(
            "[scheduler] lease renewal lost; another run may have taken over; aborting remaining jobs",
          );
          return;
        }
        leaseValidUntilMs = expiresAt.getTime();
      })
      .catch((error: unknown) => {
        if (!runActive) return;
        console.error(
          "[scheduler] lease renewal failed:",
          error instanceof Error ? error.message : String(error),
        );
        if (Date.now() >= leaseValidUntilMs) {
          abortForLostLease(
            "[scheduler] lease expired during failed renewal; aborting remaining jobs",
          );
        }
      })
      .finally(() => {
        renewalInFlight = false;
      });
  }, SCHEDULER_LEASE_RENEW_MS);
  renewalTimer.unref();

  try {
    return await runScheduledJobs(undefined, { shouldContinue });
  } finally {
    runActive = false;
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
  if (result.rescoredAssessments !== undefined) {
    parts.push(`rescoredAssessments=${result.rescoredAssessments}`);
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
