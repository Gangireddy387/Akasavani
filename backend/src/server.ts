import "dotenv/config";
import fs from "fs";
import http from "http";
import https from "https";
import path from "path";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { closePool } from "./shared/database/postgres.js";
import { quitRedis } from "./shared/cache/redis.js";
import { closeSocketServer, initSocket } from "./shared/realtime/socket.js";
import { captureException, flushSentry, initSentry } from "./shared/logging/sentry.js";

initSentry();

const app = createApp();

function tlsPath(raw: string | undefined) {
  if (!raw?.trim()) return "";
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}

const tlsKey = tlsPath(process.env.TLS_KEY_FILE);
const tlsCert = tlsPath(process.env.TLS_CERT_FILE);
const useHttps = Boolean(tlsKey && tlsCert && fs.existsSync(tlsKey) && fs.existsSync(tlsCert));
const server = useHttps
  ? https.createServer({ key: fs.readFileSync(tlsKey), cert: fs.readFileSync(tlsCert) }, app)
  : http.createServer(app);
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

server.listen(env.port, "0.0.0.0", () => {
  const scheme = useHttps ? "https" : "http";
  console.log(`Akasavani API running on ${scheme}://localhost:${env.port}`);
  console.log(`Socket.IO ready on ${scheme}://localhost:${env.port}`);
  console.log(
    process.env.DATABASE_URL
      ? "Postgres DB: managed DATABASE_URL"
      : `Postgres DB: ${env.db.name}@${env.db.host}:${env.db.port}`,
  );
  if (env.redisUrl) {
    console.log(`Feed cache Redis: ${env.redisUrl} (TTL ${env.feedCacheTtlSec}s)`);
    void import("./shared/cache/redis.js").then(({ getRedis }) => getRedis());
  } else {
    console.log("Feed cache Redis: off (set REDIS_URL to enable)");
  }
  void import("./shared/notifications/districtDigest.js").then(({ startDistrictDigestScheduler }) => {
    startDistrictDigestScheduler();
  });
  console.log(
    `Media storage: ${env.s3.configured ? `S3 bucket ${env.s3.bucket} → ${env.s3.publicBaseUrl}` : "local disk (set S3_* to use object storage)"}`,
  );
  void import("./shared/media/videoPipeline.js").then(({ resumePendingTranscodes }) =>
    resumePendingTranscodes(),
  );
  void import("./modules/earnings/earnings.service.js").then(({ startViewBonusSweep }) =>
    startViewBonusSweep(),
  );
});