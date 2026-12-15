"use client";

import { useEffect, useRef, useState, useTransition } from "react";

type UseServerTableOptions<TFilters, TResult> = {
  initialResult: TResult;
  initialFilters: TFilters;
  load: (filters: TFilters, page: number) => Promise<TResult>;
  syncUrl?: (filters: TFilters, page: number) => void;
};

type ServerSnapshot<TFilters, TResult> = {
  result: TResult;
  filters: TFilters;
  filtersKey: string;
};

function serialiseFilters(filters: unknown): string {
  return JSON.stringify(filters);
}

function resultPageOf(result: unknown): number | undefined {
  if (typeof result !== "object" || result === null || !("page" in result)) {
    return undefined;
  }
  const page = (result as { page?: unknown }).page;
  return typeof page === "number" ? page : undefined;
}

export function useServerTable<TFilters, TResult>({
  initialResult,
  initialFilters,
  load,
  syncUrl,
}: UseServerTableOptions<TFilters, TResult>) {
  const [result, setResult] = useState(initialResult);
  const [filters, setFilters] = useState(initialFilters);
  const [error, setError] = useState<unknown>(null);
  const [isPending, startTransition] = useTransition();
  const latestRequest = useRef(0);
  const settledRequest = useRef(0);
  const serverResult = useRef(initialResult);
  const serverFiltersKey = useRef(serialiseFilters(initialFilters));
  const pendingServer = useRef<ServerSnapshot<TFilters, TResult> | null>(null);
  const latestFilters = useRef(initialFilters);
  const appliedFilters = useRef(initialFilters);
  const loadRef = useRef(load);
  const syncUrlRef = useRef(syncUrl);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    syncUrlRef.current = syncUrl;
  }, [syncUrl]);

  const initialFiltersKey = serialiseFilters(initialFilters);

  useEffect(() => {
    const resultChanged = serverResult.current !== initialResult;
    const filtersChanged = serverFiltersKey.current !== initialFiltersKey;
    if (!resultChanged && !filtersChanged) return;

    serverResult.current = initialResult;
    serverFiltersKey.current = initialFiltersKey;

    const filtersMatchLatest =
      initialFiltersKey === serialiseFilters(latestFilters.current);
    if (!resultChanged && filtersMatchLatest) return;

    const snapshot: ServerSnapshot<TFilters, TResult> = {
      result: initialResult,
      filters: initialFilters,
      filtersKey: initialFiltersKey,
    };

    if (latestRequest.current !== settledRequest.current) {
      pendingServer.current = snapshot;
      return;
    }

    pendingServer.current = null;
    latestFilters.current = initialFilters;
    appliedFilters.current = initialFilters;
    setResult(initialResult);
    setFilters(initialFilters);
    setError(null);
  }, [initialResult, initialFilters, initialFiltersKey]);

  function applyServerSnapshot(snapshot: ServerSnapshot<TFilters, TResult>) {
    latestFilters.current = snapshot.filters;
    appliedFilters.current = snapshot.filters;
    setResult(snapshot.result);
    setFilters(snapshot.filters);
  }

  function refresh(nextFilters: TFilters, nextPage: number) {
    const requestId = latestRequest.current + 1;
    latestRequest.current = requestId;
    latestFilters.current = nextFilters;

    startTransition(async () => {
      try {
        const nextResult = await loadRef.current(nextFilters, nextPage);
        if (requestId !== latestRequest.current) return;

        const pending = pendingServer.current;
        pendingServer.current = null;
        const pendingPage = pending ? resultPageOf(pending.result) : undefined;
        if (
          pending &&
          pending.filtersKey === serialiseFilters(nextFilters) &&
          (pendingPage === undefined || pendingPage === nextPage)
        ) {
          applyServerSnapshot(pending);
          setError(null);
          return;
        }

        latestFilters.current = nextFilters;
        appliedFilters.current = nextFilters;
        setResult(nextResult);
        setFilters(nextFilters);
        setError(null);
        syncUrlRef.current?.(nextFilters, nextPage);
      } catch (nextError) {
        if (requestId !== latestRequest.current) return;

        const pending = pendingServer.current;
        pendingServer.current = null;
        if (pending) {
          applyServerSnapshot(pending);
        } else {
          latestFilters.current = appliedFilters.current;
        }
        setError(nextError);
      } finally {
        settledRequest.current = Math.max(settledRequest.current, requestId);
      }
    });
  }

  function getLatestFilters() {
    return latestFilters.current;
  }

  return { result, filters, error, isPending, refresh, getLatestFilters };
}
