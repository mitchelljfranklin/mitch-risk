const store = new Map<
  string,
  { count: number; limit: number; resetAt: number; lastSeenAt: number }
>();

const WINDOW_MS = 60_000;
const MAX_TRACKED_KEYS = 100_000;
const MAX_PER_NAMESPACE = 5_000;
const SWEEP_INTERVAL_MS = 60_000;

let lastSweepAt = 0;

function getKey(namespace: string, identifier: string): string {
  return `${namespace}:${identifier}`;
}

function sweepExpired(now: number): void {
  if (now - lastSweepAt < SWEEP_INTERVAL_MS) {
    return;
  }
  lastSweepAt = now;
  for (const [key, entry] of store) {
    if (now >= entry.resetAt) {
      store.delete(key);
    }
  }
}

function namespaceCount(namespace: string): number {
  const prefix = `${namespace}:`;
  let count = 0;
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) count++;
  }
  return count;
}

function evictOldest(now: number, namespace?: string): void {
  const prefix = namespace ? `${namespace}:` : null;
  let oldestNonBlockedKey: string | null = null;
  let oldestNonBlockedSeenAt = Number.POSITIVE_INFINITY;
  let oldestKey: string | null = null;
  let oldestSeenAt = Number.POSITIVE_INFINITY;
  for (const [key, entry] of store) {
    if (prefix && !key.startsWith(prefix)) continue;
    if (entry.resetAt <= now) {
      store.delete(key);
      return;
    }
    if (
      entry.count < entry.limit &&
      entry.lastSeenAt < oldestNonBlockedSeenAt
    ) {
      oldestNonBlockedSeenAt = entry.lastSeenAt;
      oldestNonBlockedKey = key;
    }
    if (entry.lastSeenAt < oldestSeenAt) {
      oldestSeenAt = entry.lastSeenAt;
      oldestKey = key;
    }
  }
  const keyToDelete = oldestNonBlockedKey ?? oldestKey;
  if (keyToDelete) {
    store.delete(keyToDelete);
  }
}

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

function secondsUntil(resetAt: number, now: number): number {
  return Math.max(1, Math.ceil((resetAt - now) / 1000));
}

export function rateLimitWithRetryAfter(
  namespace: string,
  identifier: string,
  limit: number,
): RateLimitResult {
  const key = getKey(namespace, identifier);
  const now = Date.now();

  sweepExpired(now);

  const entry = store.get(key);
  if (!entry || now >= entry.resetAt) {
    if (store.size >= MAX_TRACKED_KEYS) {
      evictOldest(now);
    }
    if (namespaceCount(namespace) >= MAX_PER_NAMESPACE) {
      evictOldest(now, namespace);
    }
    const resetAt = now + WINDOW_MS;
    store.set(key, { count: 1, limit, resetAt, lastSeenAt: now });
    return { allowed: true, retryAfterSeconds: secondsUntil(resetAt, now) };
  }

  entry.limit = limit;
  entry.lastSeenAt = now;
  if (entry.count < limit) {
    entry.count += 1;
    return {
      allowed: true,
      retryAfterSeconds: secondsUntil(entry.resetAt, now),
    };
  }

  return {
    allowed: false,
    retryAfterSeconds: secondsUntil(entry.resetAt, now),
  };
}

export function rateLimit(
  namespace: string,
  identifier: string,
  limit: number,
): boolean {
  return rateLimitWithRetryAfter(namespace, identifier, limit).allowed;
}

export function peekRateLimit(
  namespace: string,
  identifier: string,
  limit: number,
): RateLimitResult {
  const key = getKey(namespace, identifier);
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || now >= entry.resetAt) {
    return { allowed: true, retryAfterSeconds: 60 };
  }
  if (entry.count < limit) {
    return {
      allowed: true,
      retryAfterSeconds: secondsUntil(entry.resetAt, now),
    };
  }
  return {
    allowed: false,
    retryAfterSeconds: secondsUntil(entry.resetAt, now),
  };
}

export function resetRateLimitStore(): void {
  store.clear();
  lastSweepAt = 0;
}

export function getRateLimitStoreSize(): number {
  return store.size;
}
