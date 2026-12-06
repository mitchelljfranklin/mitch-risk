export const MANAGED_STORAGE_PREFIX = "mitch-risk/";

export function toManagedStorageKey(path: string): string {
  return path.startsWith(MANAGED_STORAGE_PREFIX)
    ? path
    : `${MANAGED_STORAGE_PREFIX}${path}`;
}

export function isManagedStorageKey(key: string): boolean {
  const normalised = key.replace(/^"+|"+$/g, "");
  return normalised.startsWith(MANAGED_STORAGE_PREFIX);
}
