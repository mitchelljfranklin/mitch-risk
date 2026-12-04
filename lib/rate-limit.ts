const store = new Map<string, { count: number; resetAt: number }>();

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

function evictOldest(namespace?: string): void {
  if (namespace) {
    const prefix = `${namespace}:`;
    for (const key of store.keys()) {
      if (key.startsWith(prefix)) {
        store.delete(key);
        return;
      }
    }
  }

  const oldestKey = store.keys().next().value;
  if (oldestKey) {
    store.delete(oldestKey);
  }
}

export function rateLimit(
  namespace: string,
  identifier: string,
  limit: number,
): boolean {
  const key = getKey(namespace, identifier);
  const now = Date.now();

  sweepExpired(now);

  const entry = store.get(key);
  if (!entry || now >= entry.resetAt) {
    if (store.size >= MAX_TRACKED_KEYS) {
      evictOldest();
    }
    if (namespaceCount(namespace) >= MAX_PER_NAMESPACE) {
      evictOldest(namespace);
    }
    store.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }

  if (entry.count < limit) {
    entry.count += 1;
    return true;
  }

  return false;
}

export function resetRateLimitStore(): void {
  store.clear();
  lastSweepAt = 0;
}

export function getRateLimitStoreSize(): number {
  return store.size;
}
