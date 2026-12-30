export const IDLE_ACTIVITY_STORAGE_KEY = "mitch-risk:idle-activity";

export function parseIdleActivityTimestamp(
  value: string | null,
): number | null {
  if (!value) return null;
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  return timestamp;
}

export function announceIdleActivity(timestamp: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(IDLE_ACTIVITY_STORAGE_KEY, String(timestamp));
  } catch {
    return;
  }
}
