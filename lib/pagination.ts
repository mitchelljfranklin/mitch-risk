export const LIST_PAGE_SIZES = [10, 25, 50, 100] as const;

export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const DEFAULT_LIST_PAGE_SIZE: ListPageSize = 10;

export function resolveListPageSize(
  value: string | number | undefined,
): ListPageSize {
  const parsed =
    typeof value === "number" ? value : value ? Number(value) : Number.NaN;
  return (LIST_PAGE_SIZES as readonly number[]).includes(parsed)
    ? (parsed as ListPageSize)
    : DEFAULT_LIST_PAGE_SIZE;
}

export function serialiseListPageSize(size: ListPageSize): string | undefined {
  return size === DEFAULT_LIST_PAGE_SIZE ? undefined : String(size);
}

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
