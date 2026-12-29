export const BASELINE_SECURITY_HEADERS: Record<string, string> = {
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "permissions-policy":
    "camera=(), microphone=(), geolocation=(), browsing-topics=()",
};

export function applySecurityHeaders(headers: Headers): void {
  for (const [name, value] of Object.entries(BASELINE_SECURITY_HEADERS)) {
    headers.set(name, value);
  }
}

export function securityHeaderConfigEntries(): {
  key: string;
  value: string;
}[] {
  return Object.entries(BASELINE_SECURITY_HEADERS).map(([key, value]) => ({
    key,
    value,
  }));
}
