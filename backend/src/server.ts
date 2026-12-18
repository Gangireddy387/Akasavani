import "dotenv/config";
import http from "http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { initSocket } from "./shared/realtime/socket.js";

const app = createApp();
const server = http.createServer(app);
initSocket(server);

server.listen(env.port, () => {
  console.log(`Akasavani API running on http://localhost:${env.port}`);
  console.log(`Socket.IO ready on http://localhost:${env.port}`);
  console.log(`Postgres DB: ${env.db.name}@${env.db.host}:${env.db.port}`);
  if (env.redisUrl) {
    console.log(`Feed cache Redis: ${env.redisUrl} (TTL ${env.feedCacheTtlSec}s)`);
    // Touch client so it connects at boot (no-op if Redis is down).
    void import("./shared/cache/redis.js").then(({ getRedis }) => getRedis());
  } else {
    console.log("Feed cache Redis: off (set REDIS_URL to enable)");
  }
  void import("./shared/notifications/districtDigest.js").then(({ startDistrictDigestScheduler }) => {
    startDistrictDigestScheduler();
  });
});
