export function buildBackParam(
  path: string,
  searchParams: Record<string, string | undefined>,
  keys: string[],
): string {
  const params = new URLSearchParams();
  for (const key of keys) {
    const value = searchParams[key];
    if (value) params.set(key, value);
  }
  const query = params.toString();
  const returnPath = query ? `${path}?${query}` : path;
  return `?back=${encodeURIComponent(returnPath)}`;
}

export function resolveBackHref(
  back: string | undefined,
  prefix: string,
  fallback: string,
): string {
  const matchesPrefix = back === prefix || back?.startsWith(`${prefix}?`);
  return back && matchesPrefix ? back : fallback;
}

export function resolveTab(
  rawTab: string | null,
  allowedTabs: string[],
  defaultTab: string,
): string {
  return rawTab && allowedTabs.includes(rawTab) ? rawTab : defaultTab;
}

// Serialises active filter values into a query-string fragment so paginated
// tables can carry their filters through page links. Empty/undefined values
// are skipped; returns "" when nothing is set.
export function buildFilterQueryString(
  filters: Record<string, string | undefined>,
): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") {
      params.set(name, value);
    }
  }
  return params.toString();
}

export function filterQueryDiffers(
  rawFilters: Record<string, string | null | undefined>,
  normalisedFilters: Record<string, string | undefined>,
): boolean {
  return Object.entries(normalisedFilters).some(
    ([name, normalisedValue]) =>
      (rawFilters[name] ?? "") !== (normalisedValue ?? ""),
  );
}

// Keeps the address bar shareable while an in-place list refresh avoids a
// navigation. Empty values and the default page are removed from the URL.
export function replaceFilterQuery(
  filters: Record<string, string | undefined>,
  options?: { page?: number; pageParam?: string; remove?: string[] },
): void {
  const params = new URLSearchParams(window.location.search);
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
    else params.delete(name);
  }
  for (const name of options?.remove ?? []) {
    params.delete(name);
  }

  const pageParam = options?.pageParam ?? "page";
  if (options?.page && options.page > 1) {
    params.set(pageParam, String(options.page));
  } else {
    params.delete(pageParam);
  }

  const query = params.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}`,
  );
}
