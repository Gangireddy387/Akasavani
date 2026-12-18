import { Redis } from "ioredis";
import { env } from "../../config/env.js";

let client: Redis | null = null;
let warnedOffline = false;

/** Lazy Redis client — null when REDIS_URL is unset or connection fails. */
export function getRedis(): Redis | null {
  if (!env.redisUrl) return null;
  if (client) return client;

  try {
    client = new Redis(env.redisUrl, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      lazyConnect: true,
      connectTimeout: 2_000,
      retryStrategy(times: number) {
        if (times > 4) return null;
        return Math.min(times * 200, 1_000);
      },
    });

    client.on("error", (err: Error) => {
      if (!warnedOffline) {
        warnedOffline = true;
        console.warn("[redis] unavailable — feed cache disabled:", err.message);
      }
    });

    client.on("ready", () => {
      warnedOffline = false;
      console.log("[redis] feed cache connected");
    });

    void client.connect().catch(() => {
      /* error handler logs once */
    });

    return client;
  } catch (err) {
    console.warn("[redis] init failed — feed cache disabled:", err);
    client = null;
    return null;
  }
}

export async function cacheGetJson<T>(key: string): Promise<T | null> {
  const redis = getRedis();
  if (!redis) return null;
  try {
    const raw = await redis.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function cacheSetJson(
  key: string,
  value: unknown,
  ttlSec: number,
): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(key, JSON.stringify(value), "EX", Math.max(1, ttlSec));
  } catch {
    /* ignore */
  }
}

/**
 * SET key NX EX ttl — returns true if this process won the slot.
 * Used for view dedupe when Redis is up; callers fall back locally if false/null.
 */
export async function cacheSetNx(
  key: string,
  ttlSec: number,
  value = "1",
): Promise<boolean | null> {
  const redis = getRedis();
  if (!redis) return null;
  try {
    const ok = await redis.set(key, value, "EX", Math.max(1, ttlSec), "NX");
    return ok === "OK";
  } catch {
    return null;
  }
}

/** Delete keys matching prefix* (SCAN + DEL). */
/** Graceful shutdown — drop cached client reference and QUIT. */
export async function quitRedis(): Promise<void> {
  const c = client;
  client = null;
  warnedOffline = false;
  if (!c) return;
  try {
    await c.quit();
  } catch {
    try {
      c.disconnect();
    } catch {
      /* ignore */
    }
  }
}

export async function cacheDeleteByPrefix(prefix: string): Promise<number> {
  const redis = getRedis();
  if (!redis) return 0;
  let removed = 0;
  try {
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(cursor, "MATCH", `${prefix}*`, "COUNT", 100);
      cursor = next;
      if (keys.length) {
        removed += await redis.del(...keys);
      }
    } while (cursor !== "0");
  } catch {
    return removed;
  }
  return removed;
}
