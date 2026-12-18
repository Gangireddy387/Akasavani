import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchQuery,
  getQueryState,
  invalidateQueries,
  resetQueryCacheForTests,
  subscribe,
} from "./queryCache";

afterEach(() => {
  resetQueryCacheForTests();
  vi.useRealTimers();
});

describe("queryCache", () => {
  it("dedupes in-flight fetches for the same key", async () => {
    const fetcher = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return "ok";
    });

    const [a, b] = await Promise.all([
      fetchQuery("dedupe", fetcher),
      fetchQuery("dedupe", fetcher),
    ]);

    expect(a).toBe("ok");
    expect(b).toBe("ok");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("invalidateQueries(prefix) refetches active keys and updates data", async () => {
    let value = 1;
    const fetcher = vi.fn(async () => value);

    const first = await fetchQuery("items:list", fetcher, { staleTime: 60_000 });
    expect(first).toBe(1);
    expect(fetcher).toHaveBeenCalledTimes(1);

    const unsub = subscribe("items:list", () => {});
    value = 2;
    invalidateQueries("items:");
    await vi.waitFor(() => expect(getQueryState<number>("items:list")?.data).toBe(2));
    expect(fetcher.mock.calls.length).toBeGreaterThanOrEqual(2);
    unsub();

    const other = getQueryState<number>("items:detail:1");
    expect(other).toBeUndefined();
  });

  it("invalidateQueries does not refetch keys outside the prefix", async () => {
    const jobsFetcher = vi.fn(async () => ["job"]);
    const usersFetcher = vi.fn(async () => ["user"]);

    await fetchQuery("jobs:all", jobsFetcher, { staleTime: 60_000 });
    await fetchQuery("users:all", usersFetcher, { staleTime: 60_000 });
    expect(jobsFetcher).toHaveBeenCalledTimes(1);
    expect(usersFetcher).toHaveBeenCalledTimes(1);

    const unsub = subscribe("jobs:all", () => {});
    invalidateQueries("jobs:");
    await vi.waitFor(() => expect(jobsFetcher.mock.calls.length).toBe(2));
    expect(usersFetcher).toHaveBeenCalledTimes(1);
    unsub();
  });
});