"use client";

import { useEffect, useRef, useState, useTransition } from "react";

type UseServerTableOptions<TFilters, TResult> = {
  initialResult: TResult;
  initialFilters: TFilters;
  load: (filters: TFilters, page: number) => Promise<TResult>;
  syncUrl?: (filters: TFilters, page: number) => void;
};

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
  const serverFilters = useRef(initialFilters);
  const latestFilters = useRef(initialFilters);
  const loadRef = useRef(load);
  const syncUrlRef = useRef(syncUrl);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    syncUrlRef.current = syncUrl;
  }, [syncUrl]);

  useEffect(() => {
    serverFilters.current = initialFilters;
  }, [initialFilters]);

  useEffect(() => {
    if (serverResult.current === initialResult) return;
    serverResult.current = initialResult;

    if (latestRequest.current !== settledRequest.current) return;
    latestFilters.current = serverFilters.current;
    setResult(initialResult);
    setFilters(serverFilters.current);
  }, [initialResult]);

  const initialFiltersKey = JSON.stringify(initialFilters);

  useEffect(() => {
    if (latestRequest.current !== settledRequest.current) return;
    if (initialFiltersKey === JSON.stringify(latestFilters.current)) return;
    serverResult.current = initialResult;
    latestFilters.current = serverFilters.current;
    setResult(initialResult);
    setFilters(serverFilters.current);
  }, [initialFiltersKey, initialResult]);

  function refresh(nextFilters: TFilters, nextPage: number) {
    const requestId = latestRequest.current + 1;
    latestRequest.current = requestId;
    latestFilters.current = nextFilters;

    startTransition(async () => {
      try {
        const nextResult = await loadRef.current(nextFilters, nextPage);
        if (requestId === latestRequest.current) {
          setResult(nextResult);
          setFilters(nextFilters);
          setError(null);
          syncUrlRef.current?.(nextFilters, nextPage);
        }
      } catch (nextError) {
        if (requestId === latestRequest.current) {
          setError(nextError);
        }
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
