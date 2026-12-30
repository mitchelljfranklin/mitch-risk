function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

export function buildResetPasswordUrl(appUrl: string, token: string): string {
  return `${stripTrailingSlashes(appUrl)}/reset-password#token=${encodeURIComponent(token)}`;
}

export function buildBreakGlassUrl(appUrl: string, token: string): string {
  return `${stripTrailingSlashes(appUrl)}/login#breakGlass=${encodeURIComponent(token)}`;
}

export function readTokenFromFragment(hash: string, key: string): string {
  const fragment = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!fragment) return "";
  return new URLSearchParams(fragment).get(key)?.trim() ?? "";
}
