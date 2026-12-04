export function normalisePage(page: number | undefined): number {
  return typeof page === "number" && Number.isFinite(page) && page > 0
    ? Math.trunc(page)
    : 1;
}

export function normalisePageSize(
  pageSize: number | undefined,
  fallback: number,
  max: number,
): number {
  if (
    typeof pageSize !== "number" ||
    !Number.isFinite(pageSize) ||
    pageSize <= 0
  ) {
    return fallback;
  }
  return Math.min(Math.trunc(pageSize), max);
}
