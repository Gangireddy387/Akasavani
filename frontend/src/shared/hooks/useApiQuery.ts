"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchQuery,
  getQueryState,
  invalidateQueries,
  subscribe,
  type QueryState,
} from "./queryCache";

export { invalidateQueries, setQueryData } from "./queryCache";

export type UseApiQueryOptions = {
  enabled?: boolean;
  staleTime?: number;
};

export type UseApiQueryResult<T> = {
  data: T | undefined;
  error: Error | null;
  isLoading: boolean;
  isError: boolean;
  refetch: () => Promise<T>;
};

function readState<T>(key: string, enabled: boolean): QueryState<T> | undefined {
  if (!enabled) return undefined;
  return getQueryState<T>(key);
}

export function useApiQuery<T>(
  key: string | null | undefined,
  fetcher: () => Promise<T>,
  options?: UseApiQueryOptions,
): UseApiQueryResult<T> {
  const enabled = options?.enabled !== false && Boolean(key);
  const staleTime = options?.staleTime ?? 0;
  const queryKey = key ?? "";

  const [, setRevision] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!enabled) return;
    return subscribe(queryKey, () => setRevision((n) => n + 1));
  }, [enabled, queryKey]);

  useEffect(() => {
    if (!enabled) return;
    void fetchQuery(queryKey, () => fetcherRef.current(), { staleTime }).catch(() => {
      /* state stored on entry */
    });
  }, [enabled, queryKey, staleTime]);

  const state = readState<T>(queryKey, enabled);

  const refetch = useCallback(() => {
    if (!enabled) {
      return Promise.reject(new Error("Query is disabled"));
    }
    return fetchQuery(queryKey, () => fetcherRef.current(), { staleTime, force: true });
  }, [enabled, queryKey, staleTime]);

  const isLoading =
    enabled && (!state || state.status === "pending" || state.status === "loading");

  return {
    data: state?.data,
    error: state?.error ?? null,
    isLoading,
    isError: state?.status === "error",
    refetch,
  };
}

export type UseApiMutationOptions<TData> = {
  onSuccess?: (data: TData) => void;
  invalidatePrefixes?: string[];
};

export function useApiMutation<TData, TVariables = void>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  options?: UseApiMutationOptions<TData>,
) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const mutateAsync = useCallback(
    async (variables: TVariables) => {
      setIsPending(true);
      setError(null);
      try {
        const data = await mutationFn(variables);
        optionsRef.current?.invalidatePrefixes?.forEach((prefix) => invalidateQueries(prefix));
        optionsRef.current?.onSuccess?.(data);
        return data;
      } catch (err) {
        const next = err instanceof Error ? err : new Error(String(err));
        setError(next);
        throw next;
      } finally {
        setIsPending(false);
      }
    },
    [mutationFn],
  );

  return {
    mutate: mutateAsync,
    mutateAsync,
    isPending,
    error,
  };
}