import { describe, expect, it, vi } from "vitest";

vi.mock("../src/shared/cache/redis.js", () => ({
  getRedis: () => ({
    incr: async () => {
      throw new Error("redis down");
    },
    pexpire: async () => 1,
    pttl: async () => 1000,
    decr: async () => 0,
    del: async () => 0,
  }),
}));

describe("redis rate-limit store", () => {
  it("fails closed when Redis increment errors", async () => {
    const { createRedisRateLimitStore } = await import(
      "../src/shared/middleware/redisRateLimitStore.js"
    );
    const store = createRedisRateLimitStore("test");
    expect(store).toBeTruthy();
    store?.init?.({ windowMs: 60_000 } as never);
    const hit = await store!.increment("client");
    expect(hit.totalHits).toBe(Number.MAX_SAFE_INTEGER);
  });
});
