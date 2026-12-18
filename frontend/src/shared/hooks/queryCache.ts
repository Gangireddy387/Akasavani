export type QueryStatus = "pending" | "loading" | "success" | "error";

export type QueryState<T> = {
  data: T | undefined;
  error: Error | null;
  status: QueryStatus;
  updatedAt: number;
};

type CacheEntry = QueryState<unknown> & {
  listeners: Set<() => void>;
  fetcher?: () => Promise<unknown>;
  staleTime: number;
  promise?: Promise<void>;
};

const cache = new Map<string, CacheEntry>();

function getOrCreateEntry(key: string): CacheEntry {
  let entry = cache.get(key);
  if (!entry) {
    entry = {
      data: undefined,
      error: null,
      status: "pending",
      updatedAt: 0,
      listeners: new Set(),
      staleTime: 0,
    };
    cache.set(key, entry);
  }
  return entry;
}

function notify(key: string) {
  cache.get(key)?.listeners.forEach((listener) => listener());
}

function isStale(entry: CacheEntry, staleTime: number): boolean {
  if (entry.status !== "success") return true;
  if (staleTime <= 0) return true;
  return Date.now() - entry.updatedAt > staleTime;
}

export function getQueryState<T>(key: string): QueryState<T> | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  return {
    data: entry.data as T | undefined,
    error: entry.error,
    status: entry.status,
    updatedAt: entry.updatedAt,
  };
}

export function subscribe(key: string, listener: () => void): () => void {
  const entry = getOrCreateEntry(key);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
  };
}

export function setQueryData<T>(key: string, data: T): void {
  const entry = getOrCreateEntry(key);
  entry.data = data;
  entry.error = null;
  entry.status = "success";
  entry.updatedAt = Date.now();
  notify(key);
}

export async function fetchQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: { staleTime?: number; force?: boolean },
): Promise<T> {
  const staleTime = options?.staleTime ?? 0;
  const entry = getOrCreateEntry(key);
  entry.fetcher = fetcher as () => Promise<unknown>;
  entry.staleTime = staleTime;

  if (!options?.force && entry.status === "success" && !isStale(entry, staleTime)) {
    return entry.data as T;
  }

  if (entry.promise) {
    await entry.promise;
    if (entry.status === "error" && entry.error) throw entry.error;
    return entry.data as T;
  }

  entry.status = "loading";
  entry.error = null;
  notify(key);

  entry.promise = (async () => {
    try {
      const data = await fetcher();
      entry.data = data;
      entry.error = null;
      entry.status = "success";
      entry.updatedAt = Date.now();
    } catch (err) {
      entry.error = err instanceof Error ? err : new Error(String(err));
      entry.status = "error";
    } finally {
      entry.promise = undefined;
      notify(key);
    }
  })();

  await entry.promise;
  if (entry.error) throw entry.error;
  return entry.data as T;
}

export function invalidateQueries(prefix: string): void {
  for (const [key, entry] of cache.entries()) {
    if (!key.startsWith(prefix)) continue;
    entry.updatedAt = 0;
    const fetcher = entry.fetcher;
    if (fetcher && entry.listeners.size > 0) {
      void fetchQuery(key, fetcher, { staleTime: entry.staleTime, force: true });
    } else {
      notify(key);
    }
  }
}

/** Clears the in-memory cache (tests only). */
export function resetQueryCacheForTests(): void {
  cache.clear();
}