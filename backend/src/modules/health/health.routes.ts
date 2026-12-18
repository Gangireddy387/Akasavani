import { Router } from "express";
import { env } from "../../config/env.js";
import { getRedis } from "../../shared/cache/redis.js";
import { query } from "../../shared/database/postgres.js";

const router = Router();

/** Process start — used for uptime reporting (survives across requests). */
const startedAt = new Date();

async function checkDb(): Promise<boolean> {
  try {
    await query("SELECT 1 AS ok");
    return true;
  } catch {
    return false;
  }
}

/**
 * Redis is optional (feed cache). Report status without failing readiness
 * when REDIS_URL is unset.
 */
async function checkRedis(): Promise<"up" | "down" | "skipped"> {
  if (!env.redisUrl) return "skipped";
  const redis = getRedis();
  if (!redis) return "down";
  try {
    const pong = await redis.ping();
    return pong === "PONG" ? "up" : "down";
  } catch {
    return "down";
  }
}

function uptimePayload() {
  const uptimeSec = Math.floor(process.uptime());
  return {
    startedAt: startedAt.toISOString(),
    uptimeSec,
    uptimeHuman: formatUptime(uptimeSec),
  };
}

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/** Liveness — process is up (for load balancers; no dependency checks). */
router.get("/live", (_req, res) => {
  res.status(200).json({
    ok: true,
    service: "akasavani-backend",
    ...uptimePayload(),
    time: new Date().toISOString(),
  });
});

/**
 * Readiness — Postgres must be reachable. Redis is reported but optional.
 * Poll: GET /api/health
 */
router.get("/", async (_req, res) => {
  const [dbOk, redis] = await Promise.all([checkDb(), checkRedis()]);
  const status = dbOk ? 200 : 503;
  res.status(status).json({
    ok: dbOk,
    service: "akasavani-backend",
    time: new Date().toISOString(),
    env: env.nodeEnv,
    ...uptimePayload(),
    checks: {
      db: dbOk ? "up" : "down",
      redis,
    },
    // keep flat `db` for older monitors
    db: dbOk ? "up" : "down",
    features: {
      protectUploads: env.protectUploads,
      cdn: Boolean(env.cdnBaseUrl),
      turnConfigured: env.turn.urls.length > 0,
      publicReadRateLimit: env.isProd ? 60 : 300,
      redisConfigured: Boolean(env.redisUrl),
    },
  });
});

/** Lightweight process metrics (no secrets) — same rate limit as other /api routes. */
router.get("/metrics", (_req, res) => {
  const mem = process.memoryUsage();
  res.status(200).json({
    ok: true,
    service: "akasavani-backend",
    time: new Date().toISOString(),
    ...uptimePayload(),
    process: {
      pid: process.pid,
      nodeVersion: process.version,
      env: env.nodeEnv,
    },
    memory: {
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      externalBytes: mem.external,
    },
  });
});

export default router;
