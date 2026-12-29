const RETRYABLE_EMAIL_TYPES = new Set([
  "TEST",
  "INVITE",
  "REMINDER",
  "ESCALATION",
  "SUBMISSION",
  "CLARIFICATION",
]);

export function isEmailRetryable(type: string): boolean {
  return RETRYABLE_EMAIL_TYPES.has(type);
}
