import { isValidIpOrCidr, parseAllowedIps } from "@/lib/ip-allowlist";
import {
  ALL_PERMISSIONS,
  arePermissionsSubset,
  isValidPermission,
} from "@/lib/permissions";

export type ApiKeyPermissionResult =
  { ok: true; permissions: string[] } | { ok: false };

export type ApiKeyContainmentSubject = {
  permissions: readonly string[];
  creator: { role: { permissions: readonly string[] } } | null;
};

export function canManageApiKey(params: {
  actorPermissions: readonly string[];
  key: ApiKeyContainmentSubject;
}): boolean {
  if (arePermissionsSubset(ALL_PERMISSIONS, params.actorPermissions)) {
    return true;
  }
  if (!params.key.creator) {
    return false;
  }
  return (
    arePermissionsSubset(params.key.permissions, params.actorPermissions) &&
    arePermissionsSubset(
      params.key.creator.role.permissions,
      params.actorPermissions,
    )
  );
}

export function normalizeApiKeyAllowedIps(
  input: string,
): { ok: true; allowedIps: string } | { ok: false } {
  const entries = parseAllowedIps(input);
  if (entries.some((entry) => !isValidIpOrCidr(entry))) {
    return { ok: false };
  }
  return { ok: true, allowedIps: entries.join("\n") };
}

const API_KEY_EXPIRY_DAYS = new Set(["30", "90", "180", "365"]);

export function parseApiKeyExpiry(
  input: unknown,
): { ok: true; days: number | null } | { ok: false } {
  if (typeof input !== "string") {
    return { ok: false };
  }
  const trimmed = input.trim();
  if (trimmed === "permanent") {
    return { ok: true, days: null };
  }
  if (!API_KEY_EXPIRY_DAYS.has(trimmed)) {
    return { ok: false };
  }
  return { ok: true, days: Number(trimmed) };
}

const MAX_API_KEY_RATE_LIMIT = 2_147_483_647;

export function parseApiKeyRateLimit(
  input: string,
): { ok: true; rateLimitPerMin: number | null } | { ok: false } {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return { ok: true, rateLimitPerMin: null };
  }
  if (!/^[1-9]\d*$/.test(trimmed)) {
    return { ok: false };
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value > MAX_API_KEY_RATE_LIMIT) {
    return { ok: false };
  }
  return { ok: true, rateLimitPerMin: value };
}

export function resolveApiKeyPermissions(params: {
  requestedPermissions: readonly string[];
  fullAccess: boolean;
  actorPermissions: readonly string[];
}): ApiKeyPermissionResult {
  if (params.fullAccess) {
    const permissions = params.actorPermissions.filter(isValidPermission);
    return permissions.length > 0 ? { ok: true, permissions } : { ok: false };
  }

  const requestedPermissions =
    params.requestedPermissions.filter(isValidPermission);
  if (requestedPermissions.length === 0) {
    return { ok: false };
  }
  if (!arePermissionsSubset(requestedPermissions, params.actorPermissions)) {
    return { ok: false };
  }
  return { ok: true, permissions: requestedPermissions };
}
