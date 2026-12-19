import http from "http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import { io as ioc, type Socket } from "socket.io-client";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { closeSocketServer, initSocket } from "../src/shared/realtime/socket.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

function waitFor<T = unknown>(socket: Socket, event: string, ms = 2500): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), ms);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function expectNoEvent(socket: Socket, event: string, ms = 400): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      resolve();
    }, ms);
    function onEvent() {
      clearTimeout(timer);
      socket.off(event, onEvent);
      reject(new Error(`unexpected ${event}`));
    }
    socket.on(event, onEvent);
  });
}

function connectClient(port: number, token: string): Promise<Socket> {
  const socket = ioc(`http://127.0.0.1:${port}`, {
    path: "/socket.io",
    transports: ["websocket"],
    auth: { token },
    forceNew: true,
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("socket connect timeout")), 4000);
    socket.on("connect_error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.once("realtime:ready", () => {
      clearTimeout(timer);
      resolve(socket);
    });
  });
}

describe.skipIf(!dbUp)("realtime targeting", () => {
  let server: http.Server;
  let port = 0;

  beforeAll(async () => {
    server = http.createServer(app);
    initSocket(server);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("no listen port");
    port = addr.port;
  });

  afterAll(async () => {
    await closeSocketServer();
    if (!server.listening) return;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("drops live:signal aimed at a socket outside the live room", async () => {
    const host = await registerTestUser(app);
    const stranger = await registerTestUser(app);
    await setUserRole(String(host.user.id), "reporter");
    const postId = nanoid();
    await query(
      `INSERT INTO posts
        (id, author_id, type, title, body, state, district, mandal, village, language, verified_local)
       VALUES ($1,$2,'live',$3,$4,$5,$6,$7,$8,'en',true)`,
      [
        postId,
        String(host.user.id),
        "Signal live",
        "On air.",
        String(host.user.state || "Andhra Pradesh"),
        String(host.user.district || "YSR Kadapa"),
        String(host.user.mandal || "Kadapa"),
        String(host.user.village || "Test Village"),
      ],
    );

    const hostSock = await connectClient(port, host.token);
    const strangerSock = await connectClient(port, stranger.token);
    try {
      const hosted = waitFor(hostSock, "live:publishers");
      hostSock.emit("live:host", { postId });
      hostSock.emit("live:watch", { postId });
      await hosted.catch(() => undefined);

      const denied = expectNoEvent(strangerSock, "live:signal");
      hostSock.emit("live:signal", {
        postId,
        to: strangerSock.id,
        signal: { type: "offer", sdp: "v=0" },
      });
      await denied;
    } finally {
      hostSock.close();
      strangerSock.close();
      await query(`DELETE FROM posts WHERE id = $1`, [postId]);
    }
  });

  it("relays live:signal between sockets in the same live room", async () => {
    const host = await registerTestUser(app);
    const viewer = await registerTestUser(app);
    await setUserRole(String(host.user.id), "reporter");
    const postId = nanoid();
    await query(
      `INSERT INTO posts
        (id, author_id, type, title, body, state, district, mandal, village, language, verified_local)
       VALUES ($1,$2,'live',$3,$4,$5,$6,$7,$8,'en',true)`,
      [
        postId,
        String(host.user.id),
        "Signal live ok",
        "On air.",
        String(host.user.state || "Andhra Pradesh"),
        String(host.user.district || "YSR Kadapa"),
        String(host.user.mandal || "Kadapa"),
        String(host.user.village || "Test Village"),
      ],
    );

    const hostSock = await connectClient(port, host.token);
    const viewerSock = await connectClient(port, viewer.token);
    try {
      const viewerJoined = waitFor(hostSock, "live:viewer");
      hostSock.emit("live:host", { postId });
      await new Promise((r) => setTimeout(r, 150));
      viewerSock.emit("live:watch", { postId });
      await viewerJoined;

      const got = waitFor<{ from?: string; signal?: { type?: string } }>(
        viewerSock,
        "live:signal",
      );
      hostSock.emit("live:signal", {
        postId,
        to: viewerSock.id,
        signal: { type: "offer", sdp: "v=0" },
      });
      const payload = await got;
      expect(payload.from).toBe(hostSock.id);
      expect(payload.signal?.type).toBe("offer");
    } finally {
      hostSock.close();
      viewerSock.close();
      await query(`DELETE FROM posts WHERE id = $1`, [postId]);
    }
  });

  it("drops chat:call aimed at a user with no shared conversation", async () => {
    const caller = await registerTestUser(app);
    const callee = await registerTestUser(app);
    const callerSock = await connectClient(port, caller.token);
    const calleeSock = await connectClient(port, callee.token);
    try {
      const denied = expectNoEvent(calleeSock, "chat:call");
      callerSock.emit("chat:call", {
        action: "invite",
        toUserId: String(callee.user.id),
        fromName: "Caller",
        conversationId: "no-such-conversation",
      });
      await denied;

      const deniedNoConv = expectNoEvent(calleeSock, "chat:call");
      callerSock.emit("chat:call", {
        action: "invite",
        toUserId: String(callee.user.id),
        fromName: "Caller",
      });
      await deniedNoConv;
    } finally {
      callerSock.close();
      calleeSock.close();
    }
  });

  it("relays chat:call between members of a direct conversation", async () => {
    const caller = await registerTestUser(app);
    const callee = await registerTestUser(app);
    const conversationId = nanoid();
    await query(
      `INSERT INTO conversations (id, type, title, created_by) VALUES ($1,'direct',NULL,$2)`,
      [conversationId, String(caller.user.id)],
    );
    await query(
      `INSERT INTO conversation_members (conversation_id, user_id) VALUES ($1,$2), ($1,$3)`,
      [conversationId, String(caller.user.id), String(callee.user.id)],
    );

    const callerSock = await connectClient(port, caller.token);
    const calleeSock = await connectClient(port, callee.token);
    try {
      const got = waitFor<{ action?: string; fromUserId?: string }>(calleeSock, "chat:call");
      callerSock.emit("chat:call", {
        action: "invite",
        toUserId: String(callee.user.id),
        fromName: "Caller",
        conversationId,
      });
      const payload = await got;
      expect(payload.action).toBe("invite");
      expect(payload.fromUserId).toBe(String(caller.user.id));
    } finally {
      callerSock.close();
      calleeSock.close();
      await query(`DELETE FROM conversations WHERE id = $1`, [conversationId]);
    }
  });
});
