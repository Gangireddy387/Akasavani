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
});
