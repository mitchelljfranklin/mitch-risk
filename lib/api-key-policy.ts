import { arePermissionsSubset, isValidPermission } from "@/lib/permissions";

export type ApiKeyPermissionResult =
  { ok: true; permissions: string[] } | { ok: false };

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
