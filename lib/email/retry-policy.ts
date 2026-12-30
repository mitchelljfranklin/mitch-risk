const RETRYABLE_EMAIL_TYPES = new Set([
  "TEST",
  "INVITE",
  "REMINDER",
  "ESCALATION",
  "SUBMISSION",
  "CLARIFICATION",
]);

export const NOTIFICATION_RETRY_CLAIM_STALE_MS = 5 * 60 * 1000;

export function isEmailRetryable(type: string): boolean {
  return RETRYABLE_EMAIL_TYPES.has(type);
}

export function isNotificationRetryClaimStale(
  sentAt: Date,
  nowMs: number = Date.now(),
): boolean {
  return sentAt.getTime() < nowMs - NOTIFICATION_RETRY_CLAIM_STALE_MS;
}

export function canRetryEmailLog(
  log: { status: string; type: string; sentAt: Date },
  nowMs: number = Date.now(),
): boolean {
  if (!isEmailRetryable(log.type)) {
    return false;
  }
  if (log.status === "FAILED") {
    return true;
  }
  return (
    log.status === "RETRYING" &&
    isNotificationRetryClaimStale(log.sentAt, nowMs)
  );
}
