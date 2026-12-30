export type SchedulerLastRunKey =
  | "never"
  | "justNow"
  | "lessThanMinute"
  | "minuteAgo"
  | "minutesAgo"
  | "hourAgo"
  | "hoursAgo"
  | "dayAgo"
  | "daysAgo";

export type SchedulerLastRunDescription = {
  key: SchedulerLastRunKey;
  count?: number;
};

export type SchedulerLastRunTranslator = (
  key: SchedulerLastRunKey,
  values?: { count: number },
) => string;

export const SCHEDULER_HEALTHY_WINDOW_MS = 15 * 60 * 1000;

export type SchedulerJobFailure = {
  job: string;
  message: string;
};

export type SchedulerFailureSummary = {
  runAt: string;
  failures: SchedulerJobFailure[];
};

export function parseSchedulerFailureSummary(
  value: unknown,
): SchedulerFailureSummary | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.runAt !== "string" || !Array.isArray(record.failures)) {
    return null;
  }
  const failures: SchedulerJobFailure[] = [];
  for (const entry of record.failures) {
    if (!entry || typeof entry !== "object") return null;
    const failure = entry as Record<string, unknown>;
    if (
      typeof failure.job !== "string" ||
      typeof failure.message !== "string"
    ) {
      return null;
    }
    failures.push({ job: failure.job, message: failure.message });
  }
  return { runAt: record.runAt, failures };
}

export function schedulerFailuresForRun(
  summary: SchedulerFailureSummary | null,
  lastRun: string | null,
): SchedulerJobFailure[] {
  if (!summary || !lastRun || summary.runAt !== lastRun) return [];
  return summary.failures;
}

export function parseSchedulerTimestamp(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function describeSchedulerLastRun(
  lastRun: string | null,
  nowMs = Date.now(),
): SchedulerLastRunDescription {
  const lastRunDate = parseSchedulerTimestamp(lastRun);
  if (!lastRunDate) return { key: "never" };

  const diffMs = nowMs - lastRunDate.getTime();
  if (diffMs < 0) return { key: "justNow" };

  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return { key: "lessThanMinute" };
  if (minutes === 1) return { key: "minuteAgo" };
  if (minutes < 60) return { key: "minutesAgo", count: minutes };

  const hours = Math.floor(minutes / 60);
  if (hours === 1) return { key: "hourAgo" };
  if (hours < 24) return { key: "hoursAgo", count: hours };

  const days = Math.floor(hours / 24);
  if (days === 1) return { key: "dayAgo" };
  return { key: "daysAgo", count: days };
}

export function formatSchedulerLastRun(
  lastRun: string | null,
  translate: SchedulerLastRunTranslator,
  nowMs = Date.now(),
): string {
  const description = describeSchedulerLastRun(lastRun, nowMs);
  if (description.count === undefined) {
    return translate(description.key);
  }
  return translate(description.key, { count: description.count });
}

export function isSchedulerHealthy(
  internalSchedulerEnabled: boolean,
  lastRun: string | null,
  nowMs = Date.now(),
  failures: readonly SchedulerJobFailure[] = [],
): boolean {
  if (!internalSchedulerEnabled) return false;
  if (failures.length > 0) return false;
  const lastRunDate = parseSchedulerTimestamp(lastRun);
  if (!lastRunDate) return false;
  const diffMs = nowMs - lastRunDate.getTime();
  return diffMs <= SCHEDULER_HEALTHY_WINDOW_MS;
}
