export type ServerTableSnapshot<TFilters, TResult> = {
  result: TResult;
  filters: TFilters;
  filtersKey: string;
};

export function serialiseTableFilters(filters: unknown): string {
  return JSON.stringify(filters);
}

export function resultPageOf(result: unknown): number | undefined {
  if (typeof result !== "object" || result === null || !("page" in result)) {
    return undefined;
  }
  const page = (result as { page?: unknown }).page;
  return typeof page === "number" ? page : undefined;
}

export function pendingSnapshotMatchesRequest<TFilters, TResult>(
  pending: ServerTableSnapshot<TFilters, TResult> | null,
  nextFilters: TFilters,
  nextPage: number,
): boolean {
  if (!pending) {
    return false;
  }
  if (pending.filtersKey !== serialiseTableFilters(nextFilters)) {
    return false;
  }
  const pendingPage = resultPageOf(pending.result);
  return pendingPage === undefined || pendingPage === nextPage;
}
