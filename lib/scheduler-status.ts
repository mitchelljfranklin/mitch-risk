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

const SCHEDULER_HEALTHY_WINDOW_MS = 15 * 60 * 1000;

export function describeSchedulerLastRun(
  lastRun: string | null,
  nowMs = Date.now(),
): SchedulerLastRunDescription {
  if (!lastRun) return { key: "never" };

  const lastRunMs = new Date(lastRun).getTime();
  if (Number.isNaN(lastRunMs)) return { key: "never" };

  const diffMs = nowMs - lastRunMs;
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
): boolean {
  if (!internalSchedulerEnabled || !lastRun) return false;
  const lastRunMs = new Date(lastRun).getTime();
  if (Number.isNaN(lastRunMs)) return false;
  const diffMs = nowMs - lastRunMs;
  return diffMs >= 0 && diffMs <= SCHEDULER_HEALTHY_WINDOW_MS;
}
