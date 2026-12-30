const RATE_LIMIT_CONFIG_TTL_MS = 30_000;

export type RateLimitConfigKey = "portalUploadsPerMin" | "trustDownloadsPerMin";

const cachedValues = new Map<
  RateLimitConfigKey,
  { value: number; expiresAt: number }
>();

export function getCachedRateLimitConfig(
  key: RateLimitConfigKey,
  fallback: number,
): number {
  const cached = cachedValues.get(key);
  if (!cached) {
    return fallback;
  }
  if (Date.now() < cached.expiresAt) {
    return cached.value;
  }
  cachedValues.delete(key);
  return fallback;
}

export function rememberRateLimitConfig(
  key: RateLimitConfigKey,
  value: number,
): void {
  cachedValues.set(key, {
    value,
    expiresAt: Date.now() + RATE_LIMIT_CONFIG_TTL_MS,
  });
}

export function clearRateLimitConfigCache(): void {
  cachedValues.clear();
}
