import type { Server as HttpServer } from "http";
import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import { Server } from "socket.io";
import { nanoid } from "nanoid";
import { env } from "../../config/env.js";
import { getRedis } from "../cache/redis.js";
import { query } from "../database/postgres.js";
import { isAccessJtiRevoked } from "../security/accessDenylist.js";
import { verifyAccessToken } from "../middleware/auth.middleware.js";
import type { Job, LiveJoinRequest, LiveSession } from "../types/models.js";
import { canAccessLivePost, canHostLivePost } from "./liveAuth.js";
import { canRelayChatCall } from "./chatCallAuth.js";

const ADMIN_ROLES = new Set(["admin", "super_admin"]);

let io: Server | null = null;

type CallSession = {
  conversationId: string;
  callerId: string;
  calleeId: string;
  answered: boolean;
};

/**
 * In-process call state plus optional Redis (REDIS_URL) for multi-instance.
 * Keys: rt:call:{sortedUserPair} with TTL — read-through when this process misses memory.
 */
const callSessions = new Map<string, CallSession>();
const CALL_SESSION_TTL_SEC = 2 * 60 * 60;
const CALL_REDIS_PREFIX = "rt:call:";

function callSessionKey(a: string, b: string) {
  return [a, b].sort().join(":");
}

async function persistCallSession(key: string, session: CallSession) {
  callSessions.set(key, session);
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(
      `${CALL_REDIS_PREFIX}${key}`,
      JSON.stringify(session),
      "EX",
      CALL_SESSION_TTL_SEC,
    );
  } catch {
    /* in-memory fallback */
  }
}

async function loadCallSession(key: string): Promise<CallSession | undefined> {
  const local = callSessions.get(key);
  if (local) return local;
  const redis = getRedis();
  if (!redis) return undefined;
  try {
    const raw = await redis.get(`${CALL_REDIS_PREFIX}${key}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as CallSession;
    callSessions.set(key, parsed);
    return parsed;
  } catch {
    return undefined;
  }
}

async function clearCallSession(key: string) {
  callSessions.delete(key);
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.del(`${CALL_REDIS_PREFIX}${key}`);
  } catch {
    /* ignore */
  }
}

async function recordCallHistory(opts: {
  conversationId: string;
  actorId: string;
  status: "missed" | "ended";
}) {
  const members = await query<{ user_id: string }>(
    `SELECT user_id FROM conversation_members WHERE conversation_id = $1`,
    [opts.conversationId],
  );
  if (!members.rowCount) return;

  const msgId = nanoid();
  const body = opts.status === "missed" ? "Missed video call" : "Video call";
  await query(
    `INSERT INTO messages (
       id, conversation_id, sender_id, body,
       attachment_url, attachment_name, attachment_kind, attachment_mime
     ) VALUES ($1,$2,$3,$4,NULL,$5,'call',NULL)`,
    [msgId, opts.conversationId, opts.actorId, body, opts.status],
  );
  await query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [
    opts.conversationId,
  ]);

  const sender = await query<{ name: string; avatar: string | null }>(
    `SELECT name, avatar FROM users WHERE id = $1`,
    [opts.actorId],
  );
  const createdAt = new Date().toISOString();
  const message = {
    id: msgId,
    conversationId: opts.conversationId,
    body,
    attachmentName: opts.status,
    attachmentKind: "call" as const,
    senderId: opts.actorId,
    senderName: sender.rowCount ? String(sender.rows[0].name || "") : "",
    senderAvatar:
      sender.rowCount && sender.rows[0].avatar
        ? String(sender.rows[0].avatar)
        : undefined,
    createdAt,
  };

  for (const row of members.rows) {
    io?.to(`user:${String(row.user_id)}`).emit("chat:message", { message });
  }
}

function districtRoom(district: string) {
  return `district:${district.trim().toLowerCase()}`;
}

/** Admin review events reach super admins and the admins of that district only. */
function adminRoom(district: string) {
  return `admins:${district.trim().toLowerCase()}`;
}

function toDistrictAdmins(district: string | undefined) {
  return getIO()?.to("admins:all").to(adminRoom(String(district || "")));
}

async function attachRedisAdapter(server: Server) {
  if (!env.redisUrl) return;
  try {
    const pubClient = new Redis(env.redisUrl, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      lazyConnect: true,
      connectTimeout: 2_000,
    });
    const subClient = pubClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    server.adapter(createAdapter(pubClient, subClient));
    console.log("[socket] Redis adapter enabled for multi-instance fan-out");
  } catch (err) {
    console.warn(
      "[socket] Redis adapter unavailable — single-process mode:",
      err instanceof Error ? err.message : err,
    );
  }
}

export function initSocket(httpServer: HttpServer) {
  io = new Server(httpServer, {
    path: "/socket.io",
    cors: {
      origin: env.corsOrigins,
      credentials: true,
    },
  });

  void attachRedisAdapter(io);

  io.use(async (socket, next) => {
    try {
      const authToken = socket.handshake.auth?.token;
      const queryToken = socket.handshake.query?.token;
      const token =
        (typeof authToken === "string" && authToken) ||
        (typeof queryToken === "string" && queryToken) ||
        "";
      if (!token) return next(new Error("Unauthorized"));

      const claims = verifyAccessToken(token);
      if (!claims) return next(new Error("Unauthorized"));
      if (await isAccessJtiRevoked(claims.jti)) return next(new Error("Unauthorized"));

      const userRes = await query(
        `SELECT id, role, district, state, COALESCE(account_status, 'approved') AS account_status
         FROM users WHERE id = $1`,
        [claims.sub],
      );
      if (!userRes.rowCount) return next(new Error("Unauthorized"));
      if (String(userRes.rows[0].account_status || "approved") !== "approved") {
        return next(new Error("Unauthorized"));
      }

      const user = userRes.rows[0];
      socket.data.userId = String(user.id);
      socket.data.role = String(user.role || "citizen");
      socket.data.district = String(user.district || "");
      socket.data.state = String(user.state || "");
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  type LivePub = {
    socketId: string;
    userId: string;
    name: string;
    role: "host" | "guest";
  };
  /** postId → publishers (host + approved guests) */
  const livePubs = new Map<string, Map<string, LivePub>>();
  const LIVE_PUB_TTL_SEC = 6 * 60 * 60;

  function livePubKey(postId: string) {
    return `rt:livepub:${postId}`;
  }

  function pubsFor(postId: string) {
    let m = livePubs.get(postId);
    if (!m) {
      m = new Map();
      livePubs.set(postId, m);
    }
    return m;
  }

  async function persistPub(postId: string, pub: LivePub) {
    pubsFor(postId).set(pub.socketId, pub);
    const redis = getRedis();
    if (!redis) return;
    try {
      await redis.hset(livePubKey(postId), pub.socketId, JSON.stringify(pub));
      await redis.expire(livePubKey(postId), LIVE_PUB_TTL_SEC);
    } catch {
      /* local map still serves this process */
    }
  }

  async function loadPubs(postId: string): Promise<LivePub[]> {
    const merged = new Map(pubsFor(postId));
    const redis = getRedis();
    if (redis) {
      try {
        const raw = await redis.hgetall(livePubKey(postId));
        for (const value of Object.values(raw || {})) {
          const parsed = JSON.parse(String(value)) as LivePub;
          if (parsed?.socketId) merged.set(parsed.socketId, parsed);
        }
      } catch {
        /* keep local publishers */
      }
    }
    const pubs = [...merged.values()];
    if (!io || !pubs.length) return pubs;
    try {
      const connected = new Set((await io.fetchSockets()).map((s) => s.id));
      const live: LivePub[] = [];
      for (const pub of pubs) {
        if (connected.has(pub.socketId)) {
          live.push(pub);
          continue;
        }
        pubsFor(postId).delete(pub.socketId);
        if (redis) {
          try {
            await redis.hdel(livePubKey(postId), pub.socketId);
          } catch {
            /* ignore */
          }
        }
      }
      return live;
    } catch {
      return pubs;
    }
  }

  async function removePublisher(socketId: string, postId: string) {
    const m = livePubs.get(postId);
    const pub = m?.get(socketId) || (await loadPubs(postId)).find((p) => p.socketId === socketId);
    if (!pub) return;
    m?.delete(socketId);
    const redis = getRedis();
    if (redis) {
      try {
        await redis.hdel(livePubKey(postId), socketId);
      } catch {
        /* ignore */
      }
    }
    io!.to(`live:${postId}`).emit("live:publisher-left", {
      postId,
      socketId,
      role: pub.role,
      userId: pub.userId,
    });
    const remaining = await loadPubs(postId);
    if (pub.role === "host" || remaining.length === 0) {
      if (pub.role === "host") {
        io!.to(`live:${postId}`).emit("live:host-gone", { postId });
        m?.clear();
        livePubs.delete(postId);
        if (redis) {
          try {
            await redis.del(livePubKey(postId));
          } catch {
            /* ignore */
          }
        }
      } else if (!m || m.size === 0) {
        livePubs.delete(postId);
      }
    }
  }

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string | undefined;
    const role = String(socket.data.role || "citizen");
    const district = String(socket.data.district || "");
    if (!userId) {
      socket.disconnect(true);
      return;
    }
    const authedUserId: string = userId;

    socket.join(`user:${authedUserId}`);
    if (district) socket.join(districtRoom(district));
    socket.join("locals");
    if (role === "super_admin") socket.join("admins:all");
    else if (ADMIN_ROLES.has(role) && district) socket.join(adminRoom(district));
    socket.emit("realtime:ready", { userId: authedUserId, role, district });

    async function registerPublisher(
      postId: string,
      pubRole: "host" | "guest",
    ) {
      let name = "Live";
      try {
        const u = await query(`SELECT name FROM users WHERE id = $1`, [authedUserId]);
        if (u.rowCount) name = String(u.rows[0].name || name);
      } catch {
        /* ignore */
      }
      if (pubRole === "host") {
        try {
          const allowed = await canHostLivePost(authedUserId, postId);
          if (!allowed) {
            socket.emit("live:host-denied", {
              postId,
              error: "Only the live host can publish this session",
            });
            return;
          }
        } catch {
          socket.emit("live:host-denied", {
            postId,
            error: "Host check failed",
          });
          return;
        }
      }

      if (pubRole === "guest") {
        try {
          const allowed = await canAccessLivePost(authedUserId, postId);
          if (!allowed) {
            socket.emit("live:guest-denied", { postId, error: "Live is not available" });
            return;
          }
          const ok = await query(
            `SELECT 1 FROM live_join_requests
             WHERE post_id = $1 AND requester_id = $2 AND status = 'approved'`,
            [postId, authedUserId],
          );
          if (!ok.rowCount) {
            socket.emit("live:guest-denied", { postId, error: "Not approved to join" });
            return;
          }
        } catch {
          socket.emit("live:guest-denied", { postId, error: "Join check failed" });
          return;
        }
      }

      socket.data.livePostId = postId;
      socket.data.livePubRole = pubRole;
      socket.join(`live:${postId}`);
      const pub: LivePub = { socketId: socket.id, userId: authedUserId, name, role: pubRole };
      await persistPub(postId, pub);

      const publisher = { socketId: socket.id, userId: authedUserId, name, role: pubRole };
      const currentPubs = await loadPubs(postId);
      const others = currentPubs.filter((p) => p.socketId !== socket.id);
      socket.emit("live:publishers", { postId, publishers: others });
      socket.to(`live:${postId}`).emit("live:publisher-joined", { postId, publisher });
      if (pubRole === "host") {
        socket.to(`live:${postId}`).emit("live:host-ready", { postId, hostId: userId });
      }
      // Passive watchers need an offer from this publisher.
      // Guest → host: guest sends the offer (avoid glare). Host receives via live:room.
      const roomSockets = await io!.in(`live:${postId}`).allSockets();
      for (const sid of roomSockets) {
        if (sid === socket.id) continue;
        const otherPub = currentPubs.find((p) => p.socketId === sid);
        if (otherPub) {
          if (pubRole === "guest" && otherPub.role === "host") {
            socket.emit("live:viewer", { postId, viewerId: sid, userId });
          }
          continue;
        }
        socket.emit("live:viewer", { postId, viewerId: sid });
      }
    }

    socket.on("live:host", (payload: { postId?: string }) => {
      const postId = String(payload?.postId || "").trim();
      if (!postId) return;
      void registerPublisher(postId, "host");
    });

    socket.on("live:guest", (payload: { postId?: string }) => {
      const postId = String(payload?.postId || "").trim();
      if (!postId) return;
      void registerPublisher(postId, "guest");
    });

    socket.on("live:watch", (payload: { postId?: string }) => {
      const postId = String(payload?.postId || "").trim();
      if (!postId) return;
      void (async () => {
        try {
          const allowed = await canAccessLivePost(authedUserId, postId);
          if (!allowed) {
            socket.emit("live:waiting", { postId });
            return;
          }
        } catch {
          socket.emit("live:waiting", { postId });
          return;
        }
        socket.join(`live:${postId}`);
        const pubs = await loadPubs(postId);
        if (!pubs.length) {
          socket.emit("live:waiting", { postId });
          return;
        }
        socket.emit("live:publishers", { postId, publishers: pubs });
        for (const p of pubs) {
          if (p.socketId === socket.id) continue;
          io!.to(p.socketId).emit("live:viewer", {
            postId,
            viewerId: socket.id,
            userId,
          });
        }
      })();
    });

    socket.on(
      "live:signal",
      (payload: {
        postId?: string;
        to?: string;
        from?: string;
        signal?: { type: string; sdp?: string; candidate?: unknown };
      }) => {
        const postId = String(payload?.postId || "").trim();
        const to = String(payload?.to || "").trim();
        if (!postId || !to || !payload?.signal || to === socket.id) return;
        void (async () => {
          const room = `live:${postId}`;
          if (!socket.rooms.has(room)) return;
          try {
            const members = await io!.in(room).allSockets();
            if (!members.has(to)) return;
            const allowed = await canAccessLivePost(authedUserId, postId);
            if (!allowed) return;
          } catch {
            return;
          }
          io!.to(to).emit("live:signal", {
            postId,
            from: socket.id,
            signal: payload.signal,
          });
        })();
      },
    );

    socket.on("live:unwatch", (payload: { postId?: string }) => {
      const postId = String(payload?.postId || "").trim();
      if (!postId) return;
      socket.leave(`live:${postId}`);
      void loadPubs(postId).then((pubs) => {
        for (const p of pubs) {
          io!.to(p.socketId).emit("live:viewer-left", { postId, viewerId: socket.id });
        }
      });
    });

    /** 1:1 video call signaling between user rooms */
    socket.on(
      "chat:call",
      (payload: {
        action?: string;
        toUserId?: string;
        fromName?: string;
        conversationId?: string;
        signal?: unknown;
      }) => {
        const toUserId = String(payload?.toUserId || "").trim();
        const action = String(payload?.action || "").trim();
        if (!toUserId || !action || toUserId === userId) return;

        const conversationId = payload?.conversationId
          ? String(payload.conversationId).trim()
          : "";
        if (!conversationId) return;

        void (async () => {
          try {
            const allowed = await canRelayChatCall({
              fromUserId: authedUserId,
              toUserId,
              conversationId,
              action,
            });
            if (!allowed) return;
          } catch {
            return;
          }

          const key = callSessionKey(userId, toUserId);

          if (action === "invite") {
            void persistCallSession(key, {
              conversationId,
              callerId: userId,
              calleeId: toUserId,
              answered: false,
            });
          } else if (action === "accept") {
            void loadCallSession(key).then((session) => {
              if (!session) return;
              if (session.conversationId !== conversationId) return;
              session.answered = true;
              void persistCallSession(key, session);
            });
          } else if (action === "reject" || action === "cancel" || action === "end") {
            void loadCallSession(key).then((session) => {
              if (!session) return;
              const status =
                action === "end" && session.answered ? "ended" : "missed";
              void recordCallHistory({
                conversationId: session.conversationId,
                actorId: userId,
                status,
              }).catch(() => undefined);
              void clearCallSession(key);
            });
          }

          io!.to(`user:${toUserId}`).emit("chat:call", {
            action,
            fromUserId: userId,
            fromSocketId: socket.id,
            fromName: String(payload?.fromName || "Caller"),
            conversationId,
            signal: payload?.signal,
          });
        })();
      },
    );

    socket.on("disconnect", () => {
      const hostedPostId = socket.data.livePostId as string | undefined;
      if (hostedPostId) {
        void removePublisher(socket.id, hostedPostId);
      }
    });
  });

  return io;
}

export function getIO() {
  return io;
}

export async function closeSocketServer(): Promise<void> {
  const server = io;
  io = null;
  if (!server) return;
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

export function emitLocalAlert(alert: unknown) {
  const district =
    alert && typeof alert === "object" && "location" in alert
      ? String((alert as { location?: { district?: string } }).location?.district || "")
      : "";
  if (district) {
    getIO()?.to(districtRoom(district)).emit("alert:created", { alert });
  }
  getIO()?.to("locals").emit("alert:created", { alert });
}

/** Persist + push in-app notifications to everyone in a district (best-effort). */
export async function notifyDistrictUsers(opts: {
  district: string;
  title: string;
  body: string;
  href?: string;
  kind?: string;
}) {
  const users = await query<{ id: string }>(
    `SELECT id FROM users WHERE LOWER(district) = LOWER($1) LIMIT 500`,
    [opts.district],
  );
  for (const row of users.rows) {
    const id = nanoid();
    const inserted = await query(
      `INSERT INTO notifications (id, user_id, title, body, href, kind)
       SELECT $1, id, $3, $4, $5, $6 FROM users WHERE id = $2`,
      [
        id,
        row.id,
        opts.title,
        opts.body,
        opts.href || null,
        opts.kind || "info",
      ],
    );
    if (!inserted.rowCount) continue;
    void import("../notifications/webPush.js").then(({ sendPushToUser }) =>
      sendPushToUser(row.id, {
        title: opts.title,
        body: opts.body,
        href: opts.href,
        tag: opts.kind || "info",
      }),
    );
    getIO()?.to(`user:${row.id}`).emit("notification:new", {
      notification: {
        id,
        title: opts.title,
        body: opts.body,
        href: opts.href,
        kind: opts.kind || "info",
        readAt: null,
        createdAt: new Date().toISOString(),
      },
    });
  }
}

export function emitJobPending(job: Job & { posterName?: string; posterPhone?: string }) {
  toDistrictAdmins(job.location?.district)?.emit("job:pending", { job });
}

export function emitJobReviewed(job: Job) {
  toDistrictAdmins(job.location?.district)?.emit("job:reviewed", { job });
  if (job.postedBy) {
    getIO()?.to(`user:${job.postedBy}`).emit("job:status", { job });
  }
}

export function emitLivePending(session: LiveSession) {
  toDistrictAdmins(session.location?.district)?.emit("live:pending", { session });
}

export function emitLiveReviewed(session: LiveSession) {
  toDistrictAdmins(session.location?.district)?.emit("live:reviewed", { session });
  if (session.hostId) {
    getIO()?.to(`user:${session.hostId}`).emit("live:status", { session });
  }
}

export function emitLiveJoinRequest(request: LiveJoinRequest) {
  getIO()?.to(`user:${request.hostId}`).emit("live:join-request", { request });
}

export function emitLiveJoinStatus(request: LiveJoinRequest) {
  getIO()?.to(`user:${request.requesterId}`).emit("live:join-status", { request });
  getIO()?.to(`user:${request.hostId}`).emit("live:join-updated", { request });
}

export type LiveStartedPayload = {
  postId: string;
  title: string;
  body?: string;
  type: string;
  hostId: string;
  hostName: string;
  district: string;
  createdAt: string;
  isOnAir: boolean;
};

/** Notify connected locals that a reporter went live (single room — avoids duplicate events) */
export function emitLiveStarted(payload: LiveStartedPayload) {
  const ioServer = getIO();
  if (!ioServer) return;
  ioServer.to("locals").emit("live:started", { live: payload });
}

export function emitLiveEnded(payload: { postId: string; hostId: string; district?: string }) {
  const ioServer = getIO();
  if (!ioServer) return;
  ioServer.to("locals").emit("live:ended", { live: payload });
}

/** Feed updates — locals see new/updated/removed posts without refresh */
export function emitPostCreated(post: unknown) {
  getIO()?.to("locals").emit("post:created", { post });
}

export function emitPostUpdated(post: unknown) {
  getIO()?.to("locals").emit("post:updated", { post });
}

export function emitPostDeleted(payload: { postId: string }) {
  getIO()?.to("locals").emit("post:deleted", { postId: payload.postId });
}

export function emitPostLiked(payload: {
  postId: string;
  userId: string;
  liked: boolean;
  likeCount: number;
  recentAppreciations?: unknown;
}) {
  getIO()?.to("locals").emit("post:liked", payload);
}

export function emitPostCommented(payload: {
  postId: string;
  comment: unknown;
  commentCount: number;
}) {
  getIO()?.to("locals").emit("post:commented", payload);
}

export function emitPostReported(payload: { postId: string; reportCount: number }) {
  getIO()?.to("locals").emit("post:reported", payload);
}

export function emitChatMessage(payload: {
  message: unknown;
  memberIds: string[];
}) {
  const ioServer = getIO();
  if (!ioServer) return;
  for (const uid of payload.memberIds) {
    ioServer.to(`user:${uid}`).emit("chat:message", { message: payload.message });
  }
}

export function emitChatMessageDeleted(payload: {
  conversationId: string;
  messageId: string;
  scope: "me" | "everyone";
  memberIds: string[];
  deletedBy: string;
}) {
  const ioServer = getIO();
  if (!ioServer) return;
  for (const uid of payload.memberIds) {
    ioServer.to(`user:${uid}`).emit("chat:message-deleted", {
      conversationId: payload.conversationId,
      messageId: payload.messageId,
      scope: payload.scope,
      deletedBy: payload.deletedBy,
    });
  }
}

export function emitChatViewOnceOpened(payload: {
  conversationId: string;
  messageId: string;
  openedBy: string;
  memberIds: string[];
}) {
  const ioServer = getIO();
  if (!ioServer) return;
  for (const uid of payload.memberIds) {
    ioServer.to(`user:${uid}`).emit("chat:view-once-opened", {
      conversationId: payload.conversationId,
      messageId: payload.messageId,
      openedBy: payload.openedBy,
    });
  }
}

export function emitChatConversation(payload: {
  conversation: unknown;
  memberIds: string[];
}) {
  const ioServer = getIO();
  if (!ioServer) return;
  for (const uid of payload.memberIds) {
    ioServer.to(`user:${uid}`).emit("chat:conversation", {
      conversation: payload.conversation,
    });
  }
}

export function emitChatRead(payload: {
  conversationId: string;
  userId: string;
  readAt: string;
  memberIds: string[];
}) {
  const ioServer = getIO();
  if (!ioServer) return;
  for (const uid of payload.memberIds) {
    if (uid === payload.userId) continue;
    ioServer.to(`user:${uid}`).emit("chat:read", {
      conversationId: payload.conversationId,
      userId: payload.userId,
      readAt: payload.readAt,
    });
  }
}

export function emitChatRequest(payload: {
  request: unknown;
  toUserId: string;
}) {
  getIO()?.to(`user:${payload.toUserId}`).emit("chat:request", {
    request: payload.request,
  });
}

export function emitChatRequestResolved(payload: {
  requestId: string;
  status: "accepted" | "rejected";
  fromUserId: string;
  toUserId: string;
  conversation?: unknown;
  conversationForFrom?: unknown;
  conversationForTo?: unknown;
}) {
  const ioServer = getIO();
  if (!ioServer) return;
  ioServer.to(`user:${payload.fromUserId}`).emit("chat:request-resolved", {
    requestId: payload.requestId,
    status: payload.status,
    conversation: payload.conversationForFrom ?? payload.conversation,
  });
  ioServer.to(`user:${payload.toUserId}`).emit("chat:request-resolved", {
    requestId: payload.requestId,
    status: payload.status,
    conversation: payload.conversationForTo ?? payload.conversation,
  });
}
