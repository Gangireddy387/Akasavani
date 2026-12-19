import "dotenv/config";
import http from "http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { closePool } from "./shared/database/postgres.js";
import { quitRedis } from "./shared/cache/redis.js";
import { closeSocketServer, initSocket } from "./shared/realtime/socket.js";
import { captureException, flushSentry, initSentry } from "./shared/logging/sentry.js";

initSentry();

const app = createApp();
const server = http.createServer(app);
initSocket(server);

process.on("unhandledRejection", (reason) => {
  captureException(reason);
});
process.on("uncaughtException", (err) => {
  captureException(err);
});

let shuttingDown = false;

async function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[shutdown] ${signal} — draining connections…`);

  server.close((err) => {
    if (err) console.warn("[shutdown] HTTP close error:", err.message);
  });

  try {
    await closeSocketServer();
  } catch (e) {
    console.warn("[shutdown] socket close error:", e);
  }

  try {
    await closePool();
    console.log("[shutdown] Postgres pool closed");
  } catch (e) {
    console.warn("[shutdown] pool close error:", e);
  }

  try {
    await quitRedis();
    console.log("[shutdown] Redis connection closed");
  } catch (e) {
    console.warn("[shutdown] redis quit error:", e);
  }

  try {
    await flushSentry();
  } catch {
    /* ignore */
  }

  process.exit(0);
}

process.on("SIGTERM", () => {
  void gracefulShutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void gracefulShutdown("SIGINT");
});

server.listen(env.port, () => {
  console.log(`Akasavani API running on http://localhost:${env.port}`);
  console.log(`Socket.IO ready on http://localhost:${env.port}`);
  console.log(`Postgres DB: ${env.db.name}@${env.db.host}:${env.db.port}`);
  if (env.redisUrl) {
    console.log(`Feed cache Redis: ${env.redisUrl} (TTL ${env.feedCacheTtlSec}s)`);
    void import("./shared/cache/redis.js").then(({ getRedis }) => getRedis());
  } else {
    console.log("Feed cache Redis: off (set REDIS_URL to enable)");
  }
  void import("./shared/notifications/districtDigest.js").then(({ startDistrictDigestScheduler }) => {
    startDistrictDigestScheduler();
  });
});