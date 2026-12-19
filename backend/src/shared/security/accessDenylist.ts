import { getRedis } from "../cache/redis.js";

const memory = new Map<string, number>();
let cleanupTimer: ReturnType<typeof setInterval> | null = null;

const DENY_PREFIX = "auth:deny:jti:";

function ensureMemoryCleanup() {
  if (cleanupTimer) return;
  cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [jti, expMs] of memory) {
      if (expMs <= now) memory.delete(jti);
    }
  }, 60_000);
  cleanupTimer.unref?.();
}

/** Revoke an access-token jti until its natural JWT expiry (ttlSec). */
export async function revokeAccessJti(jti: string, ttlSec: number): Promise<void> {
  const ttl = Math.max(1, ttlSec);
  ensureMemoryCleanup();
  memory.set(jti, Date.now() + ttl * 1000);
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(`${DENY_PREFIX}${jti}`, "1", "EX", ttl);
  } catch {
    /* local memory still covers this process */
  }
}

export async function isAccessJtiRevoked(jti: string | undefined): Promise<boolean> {
  if (!jti) return false;
  const redis = getRedis();
  if (redis) {
    try {
      const hit = await redis.get(`${DENY_PREFIX}${jti}`);
      if (hit) return true;
    } catch {
      /* fall through to process memory */
    }
  }
  const expMs = memory.get(jti);
  if (!expMs) return false;
  if (expMs <= Date.now()) {
    memory.delete(jti);
    return false;
  }
  return true;
}

/** Test helper — reset in-memory denylist state. */
export function _resetAccessDenylistForTests(): void {
  memory.clear();
}