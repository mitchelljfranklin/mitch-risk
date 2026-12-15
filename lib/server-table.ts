export type ServerTableSnapshot<TFilters, TResult> = {
  result: TResult;
  filters: TFilters;
  filtersKey: string;
};

export type ServerTablePendingSnapshot<TFilters, TResult> = ServerTableSnapshot<
  TFilters,
  TResult
> & {
  requestId: number;
};

export type RefreshSuccessOutcome<TFilters, TResult> =
  | {
      kind: "server-snapshot";
      snapshot: ServerTableSnapshot<TFilters, TResult>;
    }
  | {
      kind: "result";
      result: TResult;
      page: number;
    };

export type RefreshFailureOutcome<TFilters, TResult> =
  | {
      kind: "server-snapshot";
      snapshot: ServerTableSnapshot<TFilters, TResult>;
      error: null;
    }
  | {
      kind: "rollback";
      error: unknown;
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

export function resolveRefreshSuccess<TFilters, TResult>(
  pending: ServerTablePendingSnapshot<TFilters, TResult> | null,
  requestId: number,
  nextResult: TResult,
  nextPage: number,
): RefreshSuccessOutcome<TFilters, TResult> {
  if (pending && pending.requestId === requestId) {
    return { kind: "server-snapshot", snapshot: pending };
  }
  return {
    kind: "result",
    result: nextResult,
    page: resultPageOf(nextResult) ?? nextPage,
  };
}

export function resolveRefreshFailure<TFilters, TResult>(
  pending: ServerTablePendingSnapshot<TFilters, TResult> | null,
  error: unknown,
): RefreshFailureOutcome<TFilters, TResult> {
  if (pending) {
    return { kind: "server-snapshot", snapshot: pending, error: null };
  }
  return { kind: "rollback", error };
}
