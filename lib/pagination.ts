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

export const MAX_LIST_PAGE = 10_000;

export function normalisePage(page: number | undefined): number {
  if (typeof page !== "number" || !Number.isFinite(page) || page <= 0) {
    return 1;
  }
  return Math.min(Math.trunc(page), MAX_LIST_PAGE);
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

export function lastPageFor(totalCount: number, pageSize: number): number {
  if (totalCount <= 0 || pageSize <= 0) {
    return 1;
  }
  return Math.max(1, Math.ceil(totalCount / pageSize));
}

export function clampPageToTotal(
  page: number,
  pageSize: number,
  totalCount: number,
): number {
  return Math.min(normalisePage(page), lastPageFor(totalCount, pageSize));
}
