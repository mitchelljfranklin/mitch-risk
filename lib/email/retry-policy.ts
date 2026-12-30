const RETRYABLE_EMAIL_TYPES = new Set([
  "TEST",
  "INVITE",
  "REMINDER",
  "ESCALATION",
  "SUBMISSION",
  "CLARIFICATION",
]);

const PORTAL_TOKEN_EMAIL_TYPES = new Set([
  "INVITE",
  "REMINDER",
  "CLARIFICATION",
]);

export const NOTIFICATION_RETRY_CLAIM_STALE_MS = 5 * 60 * 1000;

export type EmailRetryTarget = {
  hasAssessment: boolean;
  hasUsablePortalToken: boolean;
};

export function isEmailRetryable(type: string): boolean {
  return RETRYABLE_EMAIL_TYPES.has(type);
}

export function emailRetryRequiresPortalToken(type: string): boolean {
  return PORTAL_TOKEN_EMAIL_TYPES.has(type);
}

export function isNotificationRetryClaimStale(
  sentAt: Date,
  nowMs: number = Date.now(),
): boolean {
  return sentAt.getTime() < nowMs - NOTIFICATION_RETRY_CLAIM_STALE_MS;
}

export function isEmailRetryTargetEligible(
  type: string,
  target: EmailRetryTarget,
): boolean {
  if (!isEmailRetryable(type)) {
    return false;
  }
  if (type === "TEST") {
    return true;
  }
  if (!target.hasAssessment) {
    return false;
  }
  if (emailRetryRequiresPortalToken(type) && !target.hasUsablePortalToken) {
    return false;
  }
  return true;
}

export function canRetryEmailLog(
  log: { status: string; type: string; sentAt: Date },
  target: EmailRetryTarget,
  nowMs: number = Date.now(),
): boolean {
  if (!isEmailRetryTargetEligible(log.type, target)) {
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
