import type { Options, Store, ClientRateLimitInfo } from "express-rate-limit";
import { getRedis } from "../cache/redis.js";
import { logger } from "../logging/logger.js";

/**
 * Optional Redis-backed store for express-rate-limit.
 * Returns undefined when Redis is unset/unavailable so callers keep the memory store.
 */
export function createRedisRateLimitStore(prefix: string): Store | undefined {
  const redis = getRedis();
  if (!redis) return undefined;

  let windowMs = 60_000;

  const store: Store = {
    init(options: Options) {
      windowMs = options.windowMs;
    },

    async increment(key: string): Promise<ClientRateLimitInfo> {
      const fullKey = `rl:${prefix}:${key}`;
      try {
        const hits = await redis.incr(fullKey);
        if (hits === 1) {
          await redis.pexpire(fullKey, windowMs);
        }
        let ttl = await redis.pttl(fullKey);
        if (ttl < 0) {
          await redis.pexpire(fullKey, windowMs);
          ttl = windowMs;
        }
        return {
          totalHits: hits,
          resetTime: new Date(Date.now() + Math.max(ttl, 0)),
        };
      } catch (err) {
        logger.warn({ err, key: fullKey }, "redis rate-limit increment failed");
        // Fail open for this hit — memory store is not swapped mid-flight;
        // returning a low count avoids locking everyone out on Redis blips.
        return { totalHits: 1, resetTime: new Date(Date.now() + windowMs) };
      }
    },

    async decrement(key: string): Promise<void> {
      const fullKey = `rl:${prefix}:${key}`;
      try {
        await redis.decr(fullKey);
      } catch {
        /* ignore */
      }
    },

    async resetKey(key: string): Promise<void> {
      const fullKey = `rl:${prefix}:${key}`;
      try {
        await redis.del(fullKey);
      } catch {
        /* ignore */
      }
    },
  };

  return store;
}
