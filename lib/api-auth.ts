import { verifyApiKey, isIpAllowed, extractKeyPrefix } from "@/lib/api-keys";
import { getClientIp } from "@/lib/client-ip";
import { peekRateLimit, rateLimitWithRetryAfter } from "@/lib/rate-limit";
import { auth as nextAuth } from "@/lib/auth";
import { RateLimitedError } from "@/lib/api-errors";
import { type Permission, hasPermission } from "@/lib/permissions";
import {
  findActiveApiKeysByPrefix,
  recordApiKeyUsage,
} from "@/lib/db/api-keys";
import { getAppSettingValue } from "@/lib/db/app-settings";

const DEFAULT_API_RATE_LIMIT_PER_MIN = 30;
const MAX_API_KEY_LENGTH = 256;
export const API_KEY_RATE_LIMIT_CACHE_TTL_MS = 30_000;
export const API_KEY_RATE_LIMIT_CACHE_MAX_ENTRIES = 1_000;
export const API_DEFAULT_RATE_LIMIT_CACHE_TTL_MS = 30_000;
type CachedKeyRateLimit = {
  limit: number;
  expiresAt: number;
};
type CachedDefaultRateLimit = {
  value: number;
  expiresAt: number;
};
const keyRateLimitByPrefix = new Map<string, CachedKeyRateLimit>();
let cachedDefaultRateLimit: CachedDefaultRateLimit | null = null;

export function resetApiAuthCaches(): void {
  keyRateLimitByPrefix.clear();
  cachedDefaultRateLimit = null;
}

export function getApiKeyRateLimitCacheSize(): number {
  return keyRateLimitByPrefix.size;
}

function getCachedKeyRateLimit(keyPrefix: string): number | undefined {
  const entry = keyRateLimitByPrefix.get(keyPrefix);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    keyRateLimitByPrefix.delete(keyPrefix);
    return undefined;
  }
  return entry.limit;
}

function setCachedKeyRateLimit(keyPrefix: string, limit: number): void {
  const now = Date.now();
  if (keyRateLimitByPrefix.has(keyPrefix)) {
    keyRateLimitByPrefix.delete(keyPrefix);
  } else if (
    keyRateLimitByPrefix.size >= API_KEY_RATE_LIMIT_CACHE_MAX_ENTRIES
  ) {
    let removedExpired = false;
    for (const [prefix, entry] of keyRateLimitByPrefix) {
      if (entry.expiresAt <= now) {
        keyRateLimitByPrefix.delete(prefix);
        removedExpired = true;
        break;
      }
    }
    if (!removedExpired) {
      const oldestPrefix = keyRateLimitByPrefix.keys().next().value;
      if (oldestPrefix !== undefined) {
        keyRateLimitByPrefix.delete(oldestPrefix);
      }
    }
  }
  keyRateLimitByPrefix.set(keyPrefix, {
    limit,
    expiresAt: now + API_KEY_RATE_LIMIT_CACHE_TTL_MS,
  });
}

async function isApiEnabled(): Promise<boolean> {
  const row = await getAppSettingValue("api.enabled");
  return row?.value === true;
}

function getPrecheckDefaultRateLimitPerMin(): number {
  if (cachedDefaultRateLimit) {
    if (Date.now() < cachedDefaultRateLimit.expiresAt) {
      return cachedDefaultRateLimit.value;
    }
    cachedDefaultRateLimit = null;
  }
  return DEFAULT_API_RATE_LIMIT_PER_MIN;
}

async function getDefaultRateLimitPerMin(): Promise<number> {
  const now = Date.now();
  if (cachedDefaultRateLimit && now < cachedDefaultRateLimit.expiresAt) {
    return cachedDefaultRateLimit.value;
  }
  const row = await getAppSettingValue("api.defaultRateLimitPerMin");
  const value = row?.value;
  const resolved =
    typeof value === "number" && Number.isInteger(value) && value > 0
      ? value
      : DEFAULT_API_RATE_LIMIT_PER_MIN;
  cachedDefaultRateLimit = {
    value: resolved,
    expiresAt: now + API_DEFAULT_RATE_LIMIT_CACHE_TTL_MS,
  };
  return resolved;
}

function resolveKeyRateLimit(
  configured: number | null,
  fallback: number,
): number {
  if (
    typeof configured === "number" &&
    Number.isInteger(configured) &&
    configured > 0
  ) {
    return configured;
  }
  return fallback;
}

export type AuthResult = {
  userId: string | null;
  roleId: string | null;
  permissions: string[];
  method: "session" | "apikey";
  apiKeyId?: string | null;
};

export type AuthenticateRequestOptions = {
  applySessionRateLimit?: boolean;
};

export function authResultHasPermission(
  auth: AuthResult,
  permission: Permission,
): boolean {
  return hasPermission(auth.permissions, permission);
}

export async function authenticateRequest(
  request: Request,
  options: AuthenticateRequestOptions = {},
): Promise<AuthResult | null> {
  const session = await nextAuth();
  if (session?.user?.id) {
    if (options.applySessionRateLimit !== false) {
      const sessionLimit = await getDefaultRateLimitPerMin();
      const limit = rateLimitWithRetryAfter(
        "api-session",
        session.user.id,
        sessionLimit,
      );
      if (!limit.allowed) {
        throw new RateLimitedError(limit.retryAfterSeconds);
      }
    }
    return {
      userId: session.user.id,
      roleId: session.user.roleId,
      permissions: session.user.permissions,
      method: "session",
      apiKeyId: null,
    };
  }

  const header = request.headers.get("authorization");
  if (!header) return null;

  const ip = getClientIp(request.headers);
  const precheckRate = getPrecheckDefaultRateLimitPerMin();
  const enforceFailedAttemptLimit = (
    namespace: string,
    identifier: string,
    limit: number,
  ) => {
    const failedPrecheck = peekRateLimit(namespace, identifier, limit);
    if (!failedPrecheck.allowed) {
      throw new RateLimitedError(failedPrecheck.retryAfterSeconds);
    }
  };
  const recordFailedAttempt = (
    namespace: string,
    identifier: string,
    limit: number,
  ) => {
    const failedLimit = rateLimitWithRetryAfter(namespace, identifier, limit);
    if (!failedLimit.allowed) {
      throw new RateLimitedError(failedLimit.retryAfterSeconds);
    }
  };
  const recordFailedAttemptPair = (
    keyIdentifier: string,
    limit: number,
    cachedPrefix: boolean,
  ) => {
    const keyLimit = rateLimitWithRetryAfter(
      "apikey-failed-key",
      keyIdentifier,
      limit,
    );
    const ipLimit = rateLimitWithRetryAfter("apikey-failed-ip", ip, limit);
    const cachedIpLimit = cachedPrefix
      ? rateLimitWithRetryAfter("apikey-failed-cached-ip", ip, limit)
      : null;
    if (!keyLimit.allowed) {
      throw new RateLimitedError(keyLimit.retryAfterSeconds);
    }
    if (!ipLimit.allowed) {
      throw new RateLimitedError(ipLimit.retryAfterSeconds);
    }
    if (cachedIpLimit && !cachedIpLimit.allowed) {
      throw new RateLimitedError(cachedIpLimit.retryAfterSeconds);
    }
  };

  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const keyPrefix =
    key.length >= 20 && key.length <= MAX_API_KEY_LENGTH
      ? extractKeyPrefix(key)
      : null;
  if (!keyPrefix) {
    enforceFailedAttemptLimit("apikey-failed-ip", ip, precheckRate);
    recordFailedAttempt("apikey-failed-ip", ip, precheckRate);
    return null;
  }

  const failedKeyIdentifier = JSON.stringify([ip, keyPrefix]);
  const cachedKeyLimit = getCachedKeyRateLimit(keyPrefix);
  if (cachedKeyLimit === undefined) {
    enforceFailedAttemptLimit("apikey-failed-ip", ip, precheckRate);
  } else {
    enforceFailedAttemptLimit("apikey-failed-cached-ip", ip, precheckRate);
  }
  enforceFailedAttemptLimit(
    "apikey-failed-key",
    failedKeyIdentifier,
    precheckRate,
  );

  if (cachedKeyLimit !== undefined) {
    const cachedPrecheck = peekRateLimit("apikey", keyPrefix, cachedKeyLimit);
    if (!cachedPrecheck.allowed) {
      throw new RateLimitedError(cachedPrecheck.retryAfterSeconds);
    }
  }

  const enabled = await isApiEnabled();
  if (!enabled) {
    recordFailedAttemptPair(
      failedKeyIdentifier,
      precheckRate,
      cachedKeyLimit !== undefined,
    );
    return null;
  }

  const defaultRate = await getDefaultRateLimitPerMin();
  const candidates = await findActiveApiKeysByPrefix(keyPrefix);

  let rateLimitedRetryAfter: number | null = null;
  for (const apiKey of candidates) {
    if (apiKey.expiresAt && apiKey.expiresAt < new Date()) continue;
    const keyLimit = resolveKeyRateLimit(apiKey.rateLimitPerMin, defaultRate);
    const keyPrecheck = peekRateLimit("apikey", keyPrefix, keyLimit);
    if (!keyPrecheck.allowed) {
      rateLimitedRetryAfter ??= keyPrecheck.retryAfterSeconds;
      continue;
    }
    if (!(await verifyApiKey(key, apiKey.keyHash))) continue;
    if (!isIpAllowed(apiKey.allowedIps, ip)) continue;
    if (!apiKey.creator || apiKey.creator.disabled) continue;

    const creatorPermissions = new Set(apiKey.creator.role.permissions);
    const effectivePermissions = apiKey.permissions.filter((permission) =>
      creatorPermissions.has(permission),
    );

    const keyLimitResult = rateLimitWithRetryAfter(
      "apikey",
      keyPrefix,
      keyLimit,
    );
    if (!keyLimitResult.allowed) {
      throw new RateLimitedError(keyLimitResult.retryAfterSeconds);
    }
    setCachedKeyRateLimit(keyPrefix, keyLimit);

    await recordApiKeyUsage(apiKey.id);

    return {
      userId: apiKey.creator.id,
      roleId: null,
      permissions: effectivePermissions,
      method: "apikey",
      apiKeyId: apiKey.id,
    };
  }

  if (rateLimitedRetryAfter !== null) {
    throw new RateLimitedError(rateLimitedRetryAfter);
  }

  recordFailedAttemptPair(
    failedKeyIdentifier,
    defaultRate,
    cachedKeyLimit !== undefined,
  );
  return null;
}
