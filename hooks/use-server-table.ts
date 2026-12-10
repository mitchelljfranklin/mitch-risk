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
  const loadRef = useRef(load);
  const syncUrlRef = useRef(syncUrl);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    syncUrlRef.current = syncUrl;
  }, [syncUrl]);

  function refresh(nextFilters: TFilters, nextPage: number) {
    const requestId = latestRequest.current + 1;
    latestRequest.current = requestId;

    startTransition(async () => {
      try {
        const nextResult = await loadRef.current(nextFilters, nextPage);
        if (requestId !== latestRequest.current) return;

        setResult(nextResult);
        setFilters(nextFilters);
        setError(null);
        syncUrlRef.current?.(nextFilters, nextPage);
      } catch (nextError) {
        if (requestId !== latestRequest.current) return;
        setError(nextError);
      }
    });
  }

  return { result, filters, error, isPending, refresh };
}
