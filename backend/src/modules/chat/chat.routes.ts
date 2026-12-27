import { Router } from "express";
import { nanoid } from "nanoid";
import { query, withTransaction } from "../../shared/database/postgres.js";
import { publicUserFromRow } from "../../shared/database/mappers.js";
import {
  appendKeysetDesc,
  decodeKeysetCursor,
  decodeOpaqueCursor,
  encodeKeysetCursor,
  pageOpaqueResult,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";
import { requireAuth, type AuthRequest } from "../../shared/middleware/auth.middleware.js";
import { canonicalizeUploadRef } from "../../shared/security/uploadPath.js";
import { isBlockedEitherWay } from "../../shared/safety/blocks.js";
import { directChatIsOpen, purgeAbandonedDirectChats } from "./abandonedChats.js";
import { toIsoTimestamp } from "../../shared/time/isoTimestamp.js";
import {
  emitChatMessage,
  emitChatConversation,
  emitChatRead,
  emitChatRequest,
  emitChatRequestResolved,
  emitChatMessageDeleted,
  emitChatViewOnceOpened,
} from "../../shared/realtime/socket.js";

const router = Router();

const UPLOAD_PATH =
  /^\/uploads\/[A-Za-z0-9._-]+$|^https?:\/\/.+\/uploads\/[A-Za-z0-9._-]+$/i;

function canonicalAttachmentUrl(raw: string) {
  return canonicalizeUploadRef(raw);
}

function previewBody(row: Record<string, unknown>) {
  if (row.deleted_for_everyone) return "This message was deleted";
  const kind = String(row.attachment_kind || "");
  if (kind === "call") {
    return String(row.attachment_name) === "ended"
      ? "📹 Video call"
      : "📞 Missed video call";
  }
  if (row.view_once) {
    if (kind === "video") return "🎥 View once video";
    if (kind === "image") return "📷 View once photo";
    return "View once";
  }
  const text = String(row.body || "").trim();
  if (text) return text;
  if (kind === "image") return "📷 Photo";
  if (kind === "video") return "🎥 Video";
  if (kind === "file") return `📎 ${String(row.attachment_name || "File")}`;
  return "Attachment";
}

type ReceiptStatus = "sent" | "delivered" | "read";

function mapMessage(
  r: Record<string, unknown>,
  conversationId: string,
  status?: ReceiptStatus,
  opts?: { viewerId?: string; viewOnceOpened?: boolean },
) {
  const deletedForEveryone = Boolean(r.deleted_for_everyone);
  const viewOnce = Boolean(r.view_once);
  const senderId = String(r.sender_id);
  const viewerId = opts?.viewerId;
  const isSender = viewerId ? viewerId === senderId : true;
  const viewOnceOpened = Boolean(opts?.viewOnceOpened);
  // Recipients never get the raw URL from the list API — only via view-once open
  const hideMedia = deletedForEveryone || (viewOnce && !isSender);

  return {
    id: String(r.id),
    conversationId,
    body: deletedForEveryone ? "" : String(r.body || ""),
    attachmentUrl:
      !hideMedia && r.attachment_url ? String(r.attachment_url) : undefined,
    attachmentName:
      !deletedForEveryone && r.attachment_name
        ? String(r.attachment_name)
        : undefined,
    attachmentKind:
      !deletedForEveryone && r.attachment_kind
        ? (String(r.attachment_kind) as "image" | "video" | "file" | "call")
        : undefined,
    attachmentMime:
      !deletedForEveryone && r.attachment_mime
        ? String(r.attachment_mime)
        : undefined,
    senderId,
    senderName: String(r.sender_name || ""),
    senderAvatar: r.sender_avatar ? String(r.sender_avatar) : undefined,
    createdAt: new Date(String(r.created_at)).toISOString(),
    deletedForEveryone,
    viewOnce,
    viewOnceOpened: viewOnce ? (isSender ? viewOnceOpened : viewOnceOpened) : undefined,
    status,
  };
}

async function peerReadTimes(conversationId: string, excludeUserId: string) {
  const rows = await query<{ last_read_at: Date | string | null }>(
    `SELECT last_read_at FROM conversation_members
     WHERE conversation_id = $1 AND user_id <> $2`,
    [conversationId, excludeUserId],
  );
  return rows.rows.map((r) =>
    r.last_read_at ? new Date(String(r.last_read_at)).getTime() : 0,
  );
}

function receiptForOwnMessage(createdAt: string, peerReads: number[]): ReceiptStatus {
  if (!peerReads.length) return "delivered";
  const t = new Date(createdAt).getTime();
  const allRead = peerReads.every((readAt) => readAt > 0 && readAt >= t);
  return allRead ? "read" : "delivered";
}

async function hasDirectChat(a: string, b: string) {
  const existing = await query(
    `SELECT c.id
     FROM conversations c
     JOIN conversation_members x ON x.conversation_id = c.id AND x.user_id = $1
     JOIN conversation_members y ON y.conversation_id = c.id AND y.user_id = $2
     WHERE c.type = 'direct'
     LIMIT 1`,
    [a, b],
  );
  return Boolean(existing.rowCount);
}

/** Enforce recipient privacy + caller's location scope for new DMs */
async function canStartDirect(fromUserId: string, toUserId: string) {
  const pair = await query<{
    id: string;
    district: string;
    mandal: string;
    village: string;
    chat_people_scope: string | null;
    chat_message_privacy: string | null;
  }>(
    `SELECT id, district, mandal, village, chat_people_scope, chat_message_privacy
     FROM users WHERE id = ANY($1::text[])`,
    [[fromUserId, toUserId]],
  );
  const from = pair.rows.find((r) => String(r.id) === fromUserId);
  const to = pair.rows.find((r) => String(r.id) === toUserId);
  if (!from || !to) return { ok: false as const, error: "User not found" };

  const scope = String(from.chat_people_scope || "village");
  if (String(from.district) !== String(to.district)) {
    return { ok: false as const, error: "You can only message people in your district" };
  }
  if (scope === "village" && from.village && String(from.village) !== String(to.village)) {
    return { ok: false as const, error: "Your chat list is limited to your village" };
  }
  if (scope === "mandal" && from.mandal && String(from.mandal) !== String(to.mandal)) {
    return { ok: false as const, error: "Your chat list is limited to your mandal" };
  }

  const privacy = String(to.chat_message_privacy || "everyone");
  if (privacy === "nobody") {
    return {
      ok: false as const,
      error: "This person is not accepting new messages",
    };
  }
  if (privacy === "contacts") {
    if (!(await hasDirectChat(fromUserId, toUserId))) {
      return {
        ok: false as const,
        error: "This person only accepts messages from existing chats",
      };
    }
  }
  return { ok: true as const };
}

async function userReadReceiptsEnabled(userId: string) {
  const row = await query<{ chat_read_receipts: boolean | null }>(
    `SELECT chat_read_receipts FROM users WHERE id = $1`,
    [userId],
  );
  if (!row.rowCount) return true;
  const v = row.rows[0].chat_read_receipts;
  return v === undefined || v === null ? true : Boolean(v);
}

async function peersAllowReadReceipts(conversationId: string, viewerId: string) {
  const myOn = await userReadReceiptsEnabled(viewerId);
  if (!myOn) return false;
  const peers = await query<{ chat_read_receipts: boolean | null }>(
    `SELECT u.chat_read_receipts
     FROM conversation_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.conversation_id = $1 AND m.user_id <> $2`,
    [conversationId, viewerId],
  );
  if (!peers.rowCount) return myOn;
  return peers.rows.every((r) =>
    r.chat_read_receipts === undefined || r.chat_read_receipts === null
      ? true
      : Boolean(r.chat_read_receipts),
  );
}

async function assertMember(conversationId: string, userId: string) {
  const row = await query(
    `SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2`,
    [conversationId, userId],
  );
  return Boolean(row.rowCount);
}

async function memberIds(conversationId: string) {
  const rows = await query<{ user_id: string }>(
    `SELECT user_id FROM conversation_members WHERE conversation_id = $1`,
    [conversationId],
  );
  return rows.rows.map((r) => String(r.user_id));
}

async function hydrateConversation(conversationId: string, viewerId: string) {
  const conv = await query(`SELECT * FROM conversations WHERE id = $1`, [conversationId]);
  if (!conv.rowCount) return null;
  const c = conv.rows[0];

  const members = await query(
    `SELECT u.* FROM conversation_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.conversation_id = $1
     ORDER BY u.name ASC`,
    [conversationId],
  );

  const last = await query(
    `SELECT msg.*, u.name AS sender_name
     FROM messages msg
     JOIN users u ON u.id = msg.sender_id
     JOIN conversation_members m
       ON m.conversation_id = msg.conversation_id AND m.user_id = $2
     WHERE msg.conversation_id = $1
       AND (m.cleared_at IS NULL OR msg.created_at > m.cleared_at)
       AND NOT EXISTS (
         SELECT 1 FROM message_hides h
         WHERE h.message_id = msg.id AND h.user_id = $2
       )
     ORDER BY msg.created_at DESC
     LIMIT 1`,
    [conversationId, viewerId],
  );

  const unread = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM messages msg
     JOIN conversation_members m ON m.conversation_id = msg.conversation_id
     WHERE msg.conversation_id = $1
       AND m.user_id = $2
       AND msg.sender_id <> $2
       AND COALESCE(msg.deleted_for_everyone, false) = false
       AND (m.cleared_at IS NULL OR msg.created_at > m.cleared_at)
       AND (m.last_read_at IS NULL OR msg.created_at > m.last_read_at)
       AND NOT EXISTS (
         SELECT 1 FROM message_hides h
         WHERE h.message_id = msg.id AND h.user_id = $2
       )`,
    [conversationId, viewerId],
  );

  const people = members.rows.map((r) => publicUserFromRow(r));
  const others = people.filter((p) => p.id !== viewerId);
  if (String(c.type) !== "group" && others.length === 0) return null;
  const title =
    String(c.type) === "group"
      ? String(c.title || "Group")
      : others[0]?.name || "Chat";

  return {
    id: String(c.id),
    type: String(c.type) as "direct" | "group",
    title,
    createdBy: c.created_by ? String(c.created_by) : null,
    createdAt: new Date(String(c.created_at)).toISOString(),
    updatedAt: new Date(String(c.updated_at)).toISOString(),
    members: people,
    unreadCount: Number(unread.rows[0]?.count || 0),
    lastMessage: last.rowCount
      ? {
          id: String(last.rows[0].id),
          body: previewBody(last.rows[0]),
          senderId: String(last.rows[0].sender_id),
          senderName: String(last.rows[0].sender_name || ""),
          createdAt: new Date(String(last.rows[0].created_at)).toISOString(),
        }
      : null,
  };
}

/** Local people to message — scoped by caller's chat_people_scope */
router.get("/people", requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query.q || "").trim();
  const me = await query(
    `SELECT district, mandal, village, chat_people_scope
     FROM users WHERE id = $1`,
    [req.userId],
  );
  if (!me.rowCount) return res.status(401).json({ error: "Unauthorized" });

  const district = String(me.rows[0].district || "");
  const mandal = String(me.rows[0].mandal || "");
  const village = String(me.rows[0].village || "");
  const scope = String(me.rows[0].chat_people_scope || "village");

  const params: unknown[] = [req.userId, district];
  let where = `id <> $1 AND district = $2`;

  if (scope === "village" && village) {
    params.push(village);
    where += ` AND village = $${params.length}`;
  } else if (scope === "mandal" && mandal) {
    params.push(mandal);
    where += ` AND mandal = $${params.length}`;
  }
  /* district = whole district (already filtered) */

  /* Hide people who refuse new messages / contacts-only strangers */
  where += ` AND COALESCE(chat_message_privacy, 'everyone') <> 'nobody'`;
  where += ` AND (
    COALESCE(chat_message_privacy, 'everyone') <> 'contacts'
    OR EXISTS (
      SELECT 1 FROM conversations c
      JOIN conversation_members a ON a.conversation_id = c.id AND a.user_id = $1
      JOIN conversation_members b ON b.conversation_id = c.id AND b.user_id = users.id
      WHERE c.type = 'direct'
    )
  )`;

  if (q) {
    params.push(`%${q}%`);
    where += ` AND (name ILIKE $${params.length} OR phone ILIKE $${params.length})`;
  }

  const limit = parseLimit(req.query.limit, 40, 80);
  const cursor = decodeOpaqueCursor(req.query.cursor);
  if (cursor && typeof cursor.n === "string" && typeof cursor.i === "string") {
    params.push(cursor.n, cursor.i);
    where += ` AND (name, id) > ($${params.length - 1}, $${params.length})`;
  }

  params.push(limit + 1);
  const rows = await query(
    `SELECT * FROM users WHERE ${where} ORDER BY name ASC, id ASC LIMIT $${params.length}`,
    params,
  );
  const people = rows.rows.map((r) => publicUserFromRow(r));
  const page = pageOpaqueResult(people, limit, (person) => ({
    n: person.name,
    i: person.id,
  }));
  res.json({
    people: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
    scope: scope === "mandal" || scope === "district" ? scope : "village",
  });
});

/** Total unread messages across every chat, for the Messages and notification badges. */
router.get("/unread", requireAuth, async (req: AuthRequest, res) => {
  const found = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM messages msg
     JOIN conversation_members m ON m.conversation_id = msg.conversation_id
     JOIN conversations c ON c.id = msg.conversation_id
     WHERE m.user_id = $1
       AND msg.sender_id <> $1
       AND COALESCE(msg.deleted_for_everyone, false) = false
       AND (m.cleared_at IS NULL OR msg.created_at > m.cleared_at)
       AND (m.last_read_at IS NULL OR msg.created_at > m.last_read_at)
       AND NOT EXISTS (
         SELECT 1 FROM message_hides h
         WHERE h.message_id = msg.id AND h.user_id = $1
       )
       AND (
         c.type <> 'direct'
         OR EXISTS (
           SELECT 1 FROM conversation_members peer
           WHERE peer.conversation_id = c.id AND peer.user_id <> $1
         )
       )`,
    [req.userId],
  );
  res.json({ unreadCount: Number(found.rows[0]?.count || 0) });
});

/** Inbox */
router.get("/conversations", requireAuth, async (req: AuthRequest, res) => {
  await purgeAbandonedDirectChats();
  const limit = parseLimit(req.query.limit, 40, 80);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const q = String(req.query.q || "").trim();
  const params: unknown[] = [req.userId];
  let extra = "";
  if (q) {
    params.push(`%${q}%`);
    extra += ` AND (
      COALESCE(c.title, '') ILIKE $${params.length}
      OR EXISTS (
        SELECT 1 FROM conversation_members peer
        JOIN users u ON u.id = peer.user_id
        WHERE peer.conversation_id = c.id AND u.name ILIKE $${params.length}
      )
    )`;
  }
  extra += appendKeysetDesc("c.updated_at", "c.id", cursorKey, params);
  params.push(limit + 1);
  const rows = await query(
    `SELECT c.id, c.updated_at
     FROM conversations c
     JOIN conversation_members m ON m.conversation_id = c.id
     WHERE m.user_id = $1
       AND (
         c.type <> 'direct'
         OR EXISTS (
           SELECT 1 FROM conversation_members peer
           WHERE peer.conversation_id = c.id AND peer.user_id <> $1
         )
       )${extra}
     ORDER BY c.updated_at DESC, c.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const page = pageResult(
    rows.rows.map((row) => ({
      id: String(row.id),
      updatedAt: row.updated_at as string | Date,
    })),
    limit,
    (row) => row.updatedAt,
  );
  const conversations = [];
  for (const row of page.items) {
    const item = await hydrateConversation(row.id, String(req.userId));
    if (item) conversations.push(item);
  }
  res.json({
    conversations,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

function mapChatRequest(
  row: Record<string, unknown>,
  fromUser: ReturnType<typeof publicUserFromRow>,
) {
  return {
    id: String(row.id),
    fromUserId: String(row.from_user_id),
    toUserId: String(row.to_user_id),
    note: String(row.note || ""),
    status: String(row.status || "pending") as "pending" | "accepted" | "rejected",
    createdAt: toIsoTimestamp(row.created_at),
    fromUser,
  };
}

async function createDirectConversation(
  fromUserId: string,
  toUserId: string,
  viewerId: string,
) {
  const id = nanoid();
  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO conversations (id, type, title, created_by) VALUES ($1,'direct',NULL,$2)`,
      [id, fromUserId],
    );
    await client.query(
      `INSERT INTO conversation_members (conversation_id, user_id) VALUES ($1,$2), ($1,$3)`,
      [id, fromUserId, toUserId],
    );
  });
  return hydrateConversation(id, viewerId);
}

/** Open existing direct chat, or send a chat request for new contacts */
router.post("/conversations/direct", requireAuth, async (req: AuthRequest, res) => {
  const otherId = String(req.body.userId || "").trim();
  const note = String(req.body.note || "").trim().slice(0, 200);
  if (!otherId || otherId === req.userId) {
    return res.status(400).json({ error: "Pick someone to message" });
  }
  const other = await query(`SELECT * FROM users WHERE id = $1`, [otherId]);
  if (!other.rowCount) return res.status(404).json({ error: "User not found" });
  if (await isBlockedEitherWay(String(req.userId), otherId)) {
    return res.status(403).json({ error: "You cannot message this person" });
  }

  const existing = await query(
    `SELECT c.id
     FROM conversations c
     JOIN conversation_members a ON a.conversation_id = c.id AND a.user_id = $1
     JOIN conversation_members b ON b.conversation_id = c.id AND b.user_id = $2
     WHERE c.type = 'direct'
     LIMIT 1`,
    [req.userId, otherId],
  );
  if (existing.rowCount) {
    const conversation = await hydrateConversation(String(existing.rows[0].id), String(req.userId));
    return res.json({ conversation, status: "open" as const });
  }

  const allowed = await canStartDirect(String(req.userId), otherId);
  if (!allowed.ok) {
    return res.status(403).json({ error: allowed.error });
  }

  const pending = await query(
    `SELECT * FROM chat_requests
     WHERE from_user_id = $1 AND to_user_id = $2 AND status = 'pending'
     LIMIT 1`,
    [req.userId, otherId],
  );
  if (pending.rowCount) {
    const me = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
    return res.status(200).json({
      status: "pending" as const,
      request: mapChatRequest(pending.rows[0], publicUserFromRow(me.rows[0])),
      message: "Chat request already sent — waiting for them to accept",
    });
  }

  const reverse = await query(
    `SELECT id FROM chat_requests
     WHERE from_user_id = $1 AND to_user_id = $2 AND status = 'pending'
     LIMIT 1`,
    [otherId, req.userId],
  );
  if (reverse.rowCount) {
    return res.status(200).json({
      status: "incoming" as const,
      requestId: String(reverse.rows[0].id),
      message: "They already sent you a request — accept it in Requests",
    });
  }

  const id = nanoid();
  await query(
    `INSERT INTO chat_requests (id, from_user_id, to_user_id, note, status)
     VALUES ($1,$2,$3,$4,'pending')`,
    [id, req.userId, otherId, note],
  );
  const me = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  const request = mapChatRequest(
    {
      id,
      from_user_id: req.userId,
      to_user_id: otherId,
      note,
      status: "pending",
      created_at: new Date().toISOString(),
    },
    publicUserFromRow(me.rows[0]),
  );
  emitChatRequest({ request, toUserId: otherId });
  res.status(201).json({
    status: "pending" as const,
    request,
    message: "Chat request sent — they must accept before you can chat",
  });
});

/** Incoming chat requests */
router.get("/requests", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(
    `SELECT
       r.id, r.from_user_id, r.to_user_id, r.note, r.status, r.created_at,
       u.id AS user_id, u.name, u.phone, u.avatar, u.bio, u.verified, u.role,
       u.state, u.district, u.mandal, u.village,
       u.chat_show_about, u.chat_show_photo
     FROM chat_requests r
     JOIN users u ON u.id = r.from_user_id
     WHERE r.to_user_id = $1 AND r.status = 'pending'
     ORDER BY r.created_at DESC
     LIMIT 50`,
    [req.userId],
  );
  res.json({
    requests: rows.rows.map((r) =>
      mapChatRequest(r, publicUserFromRow({ ...r, id: r.user_id })),
    ),
  });
});

/** Outgoing pending requests */
router.get("/requests/outgoing", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(
    `SELECT
       r.id, r.from_user_id, r.to_user_id, r.note, r.status, r.created_at,
       u.id AS user_id, u.name, u.phone, u.avatar, u.bio, u.verified, u.role,
       u.state, u.district, u.mandal, u.village,
       u.chat_show_about, u.chat_show_photo
     FROM chat_requests r
     JOIN users u ON u.id = r.to_user_id
     WHERE r.from_user_id = $1 AND r.status = 'pending'
     ORDER BY r.created_at DESC
     LIMIT 50`,
    [req.userId],
  );
  res.json({
    requests: rows.rows.map((r) => ({
      id: String(r.id),
      fromUserId: String(r.from_user_id),
      toUserId: String(r.to_user_id),
      note: String(r.note || ""),
      status: "pending" as const,
      createdAt: new Date(String(r.created_at)).toISOString(),
      toUser: publicUserFromRow({ ...r, id: r.user_id }),
    })),
  });
});

router.post("/requests/:id/accept", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const row = await query(`SELECT * FROM chat_requests WHERE id = $1`, [id]);
  if (!row.rowCount) return res.status(404).json({ error: "Request not found" });
  const reqRow = row.rows[0];
  if (String(reqRow.to_user_id) !== String(req.userId)) {
    return res.status(403).json({ error: "Not your request to accept" });
  }
  if (String(reqRow.status) !== "pending") {
    return res.status(400).json({ error: "Request already handled" });
  }

  const fromId = String(reqRow.from_user_id);
  const toId = String(reqRow.to_user_id);

  let conversation = null;
  if (await hasDirectChat(fromId, toId)) {
    const found = await query(
      `SELECT c.id
       FROM conversations c
       JOIN conversation_members a ON a.conversation_id = c.id AND a.user_id = $1
       JOIN conversation_members b ON b.conversation_id = c.id AND b.user_id = $2
       WHERE c.type = 'direct'
       LIMIT 1`,
      [fromId, toId],
    );
    conversation = await hydrateConversation(String(found.rows[0].id), toId);
  } else {
    conversation = await createDirectConversation(fromId, toId, toId);
  }

  await query(
    `UPDATE chat_requests SET status = 'accepted', resolved_at = NOW() WHERE id = $1`,
    [id],
  );

  const conversationForSender = conversation
    ? await hydrateConversation(conversation.id, fromId)
    : null;
  if (conversation) {
    await emitHydratedToMembers(conversation.id, [fromId, toId]);
  }
  emitChatRequestResolved({
    requestId: id,
    status: "accepted",
    fromUserId: fromId,
    toUserId: toId,
    conversation,
    conversationForFrom: conversationForSender,
    conversationForTo: conversation,
  });

  res.json({ conversation, status: "accepted" as const });
});

router.post("/requests/:id/reject", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const row = await query(`SELECT * FROM chat_requests WHERE id = $1`, [id]);
  if (!row.rowCount) return res.status(404).json({ error: "Request not found" });
  const reqRow = row.rows[0];
  if (String(reqRow.to_user_id) !== String(req.userId)) {
    return res.status(403).json({ error: "Not your request to reject" });
  }
  if (String(reqRow.status) !== "pending") {
    return res.status(400).json({ error: "Request already handled" });
  }

  await query(
    `UPDATE chat_requests SET status = 'rejected', resolved_at = NOW() WHERE id = $1`,
    [id],
  );
  emitChatRequestResolved({
    requestId: id,
    status: "rejected",
    fromUserId: String(reqRow.from_user_id),
    toUserId: String(reqRow.to_user_id),
  });
  res.json({ status: "rejected" as const });
});

const GROUP_MEMBER_CAP = 41;

async function loadConversationRow(conversationId: string) {
  const row = await query<{
    id: string;
    type: string;
    title: string | null;
    created_by: string | null;
  }>(`SELECT id, type, title, created_by FROM conversations WHERE id = $1`, [
    conversationId,
  ]);
  return row.rowCount ? row.rows[0] : null;
}

async function emitHydratedToMembers(conversationId: string, memberIdsToNotify: string[]) {
  for (const uid of memberIdsToNotify) {
    const conversation = await hydrateConversation(conversationId, uid);
    if (conversation) {
      emitChatConversation({ conversation, memberIds: [uid] });
    }
  }
}

async function assertCanAddGroupMember(adminId: string, memberId: string) {
  if (await isBlockedEitherWay(adminId, memberId)) {
    return { ok: false as const, error: "You cannot add this person" };
  }
  return canStartDirect(adminId, memberId);
}

/** Create group chat */
router.post("/conversations/group", requireAuth, async (req: AuthRequest, res) => {
  const title = String(req.body.title || "").trim();
  const memberIdsIn: string[] = Array.isArray(req.body.memberIds)
    ? Array.from(
        new Set(
          (req.body.memberIds as unknown[])
            .map((x) => String(x).trim())
            .filter((id): id is string => id.length > 0),
        ),
      )
    : [];
  if (title.length < 2) return res.status(400).json({ error: "Group name required" });
  if (memberIdsIn.length < 1) {
    return res.status(400).json({ error: "Add at least one member" });
  }

  const ids = memberIdsIn.filter((id) => id !== req.userId).slice(0, GROUP_MEMBER_CAP - 1);
  if (!ids.length) return res.status(400).json({ error: "Add at least one member" });

  for (const memberId of ids) {
    const allowed = await assertCanAddGroupMember(String(req.userId), memberId);
    if (!allowed.ok) {
      return res.status(403).json({
        error: `Cannot add member — ${allowed.error.toLowerCase()}`,
      });
    }
  }

  const found = await query(
    `SELECT id FROM users WHERE id = ANY($1::text[])`,
    [ids],
  );
  if (found.rowCount !== ids.length) {
    return res.status(400).json({ error: "Some members were not found" });
  }

  const id = nanoid();
  const allMembers = [String(req.userId), ...ids];
  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO conversations (id, type, title, created_by) VALUES ($1,'group',$2,$3)`,
      [id, title, req.userId],
    );
    for (const uid of allMembers) {
      await client.query(
        `INSERT INTO conversation_members (conversation_id, user_id) VALUES ($1,$2)`,
        [id, uid],
      );
    }
  });

  const conversation = await hydrateConversation(id, String(req.userId));
  emitChatConversation({ conversation, memberIds: allMembers });
  res.status(201).json({ conversation });
});

router.get("/conversations/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  if (!(await directChatIsOpen(id, String(req.userId)))) {
    return res.status(404).json({ error: "Chat not found" });
  }
  if (!(await assertMember(id, String(req.userId)))) {
    return res.status(403).json({ error: "Not a member of this chat" });
  }
  const conversation = await hydrateConversation(id, String(req.userId));
  if (!conversation) return res.status(404).json({ error: "Chat not found" });
  res.json({ conversation });
});

/** Rename a group. Only the creator (admin) can change the title. */
router.patch("/conversations/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const viewerId = String(req.userId);
  const title = String(req.body.title || "").trim();
  if (!(await assertMember(id, viewerId))) {
    return res.status(403).json({ error: "Not a member of this chat" });
  }
  const conv = await loadConversationRow(id);
  if (!conv) return res.status(404).json({ error: "Chat not found" });
  if (String(conv.type) !== "group") {
    return res.status(400).json({ error: "Only group chats can be renamed" });
  }
  if (String(conv.created_by || "") !== viewerId) {
    return res.status(403).json({ error: "Only the group admin can rename this chat" });
  }
  if (title.length < 2) return res.status(400).json({ error: "Group name required" });

  await query(`UPDATE conversations SET title = $2, updated_at = NOW() WHERE id = $1`, [
    id,
    title.slice(0, 80),
  ]);
  const members = await memberIds(id);
  await emitHydratedToMembers(id, members);
  const conversation = await hydrateConversation(id, viewerId);
  res.json({ conversation });
});

/** Add members to a group. Only the creator (admin) can add people. */
router.post("/conversations/:id/members", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const viewerId = String(req.userId);
  if (!(await assertMember(id, viewerId))) {
    return res.status(403).json({ error: "Not a member of this chat" });
  }
  const conv = await loadConversationRow(id);
  if (!conv) return res.status(404).json({ error: "Chat not found" });
  if (String(conv.type) !== "group") {
    return res.status(400).json({ error: "Only group chats can add members" });
  }
  if (String(conv.created_by || "") !== viewerId) {
    return res.status(403).json({ error: "Only the group admin can add members" });
  }

  const incoming: string[] = Array.isArray(req.body.memberIds)
    ? Array.from(
        new Set(
          (req.body.memberIds as unknown[])
            .map((x) => String(x).trim())
            .filter((memberId) => memberId.length > 0 && memberId !== viewerId),
        ),
      )
    : [];
  if (!incoming.length) {
    return res.status(400).json({ error: "Add at least one member" });
  }

  const existing = await memberIds(id);
  const existingSet = new Set(existing);
  const toAdd = incoming.filter((memberId) => !existingSet.has(memberId));
  if (!toAdd.length) {
    return res.status(400).json({ error: "Those people are already in this group" });
  }
  if (existing.length + toAdd.length > GROUP_MEMBER_CAP) {
    return res.status(400).json({ error: "This group is full" });
  }

  for (const memberId of toAdd) {
    const allowed = await assertCanAddGroupMember(viewerId, memberId);
    if (!allowed.ok) {
      return res.status(403).json({
        error: `Cannot add member — ${allowed.error.toLowerCase()}`,
      });
    }
  }

  const found = await query(`SELECT id FROM users WHERE id = ANY($1::text[])`, [toAdd]);
  if (found.rowCount !== toAdd.length) {
    return res.status(400).json({ error: "Some members were not found" });
  }

  await withTransaction(async (client) => {
    for (const uid of toAdd) {
      await client.query(
        `INSERT INTO conversation_members (conversation_id, user_id)
         VALUES ($1,$2)
         ON CONFLICT (conversation_id, user_id) DO NOTHING`,
        [id, uid],
      );
    }
    await client.query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [id]);
  });
  const members = await memberIds(id);
  await emitHydratedToMembers(id, members);
  const conversation = await hydrateConversation(id, viewerId);
  res.json({ conversation });
});

/**
 * Remove a group member, or leave the group.
 * Admin can remove anyone else. Any member can remove themselves.
 */
router.delete(
  "/conversations/:id/members/:userId",
  requireAuth,
  async (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const targetId = String(req.params.userId);
    const viewerId = String(req.userId);
    if (!(await assertMember(id, viewerId))) {
      return res.status(403).json({ error: "Not a member of this chat" });
    }
    const conv = await loadConversationRow(id);
    if (!conv) return res.status(404).json({ error: "Chat not found" });
    if (String(conv.type) !== "group") {
      return res.status(400).json({ error: "Only group chats can change members" });
    }
    if (!(await assertMember(id, targetId))) {
      return res.status(404).json({ error: "That person is not in this group" });
    }

    const leaving = targetId === viewerId;
    const isAdmin = String(conv.created_by || "") === viewerId;
    if (!leaving && !isAdmin) {
      return res.status(403).json({ error: "Only the group admin can remove members" });
    }

    await query(
      `DELETE FROM conversation_members WHERE conversation_id = $1 AND user_id = $2`,
      [id, targetId],
    );

    const remaining = await query<{ user_id: string }>(
      `SELECT user_id FROM conversation_members
       WHERE conversation_id = $1
       ORDER BY joined_at ASC, user_id ASC`,
      [id],
    );
    if (!remaining.rowCount) {
      await query(`DELETE FROM conversations WHERE id = $1`, [id]);
      return res.json({ ok: true, left: true, conversation: null });
    }

    if (String(conv.created_by || "") === targetId) {
      await query(`UPDATE conversations SET created_by = $2, updated_at = NOW() WHERE id = $1`, [
        id,
        String(remaining.rows[0].user_id),
      ]);
    } else {
      await query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [id]);
    }

    const remainingIds = remaining.rows.map((r) => String(r.user_id));
    await emitHydratedToMembers(id, remainingIds);
    if (leaving) {
      return res.json({ ok: true, left: true, conversation: null });
    }
    const conversation = await hydrateConversation(id, viewerId);
    res.json({ ok: true, left: false, conversation });
  },
);

router.get("/conversations/:id/messages", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const viewerId = String(req.userId);
  if (!(await directChatIsOpen(id, viewerId))) {
    return res.status(404).json({ error: "Chat not found" });
  }
  if (!(await assertMember(id, viewerId))) {
    return res.status(403).json({ error: "Not a member of this chat" });
  }

  const limit = parseLimit(req.query.limit, 50, 100);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const params: unknown[] = [id, viewerId];
  let keyset = "";
  if (cursorKey) {
    // Load older messages than the cursor (DESC page, then reverse to ASC).
    params.push(cursorKey.t, cursorKey.i);
    keyset = ` AND (msg.created_at, msg.id) < ($${params.length - 1}::timestamptz, $${params.length})`;
  }
  params.push(limit + 1);

  const rows = await query(
    `SELECT msg.*, u.name AS sender_name, u.avatar AS sender_avatar,
            EXISTS (
              SELECT 1 FROM message_views v
              WHERE v.message_id = msg.id AND v.user_id <> msg.sender_id
            ) AS view_once_opened_by_peer,
            EXISTS (
              SELECT 1 FROM message_views v
              WHERE v.message_id = msg.id AND v.user_id = $2
            ) AS view_once_opened_by_me
     FROM messages msg
     JOIN users u ON u.id = msg.sender_id
     JOIN conversation_members m
       ON m.conversation_id = msg.conversation_id AND m.user_id = $2
     WHERE msg.conversation_id = $1
       AND (m.cleared_at IS NULL OR msg.created_at > m.cleared_at)
       AND NOT EXISTS (
         SELECT 1 FROM message_hides h
         WHERE h.message_id = msg.id AND h.user_id = $2
       )
       ${keyset}
     ORDER BY msg.created_at DESC, msg.id DESC
     LIMIT $${params.length}`,
    params,
  );

  const receiptsOn = await peersAllowReadReceipts(id, viewerId);
  const peerReads = receiptsOn ? await peerReadTimes(id, viewerId) : [];

  await query(
    `UPDATE conversation_members SET last_read_at = NOW()
     WHERE conversation_id = $1 AND user_id = $2`,
    [id, viewerId],
  );

  const readAt = new Date().toISOString();
  const members = await memberIds(id);
  if (await userReadReceiptsEnabled(viewerId)) {
    emitChatRead({
      conversationId: id,
      userId: viewerId,
      readAt,
      memberIds: members,
    });
  }

  const hasMore = rows.rows.length > limit;
  const pageRows = hasMore ? rows.rows.slice(0, limit) : rows.rows;
  // Chronological order for the client (oldest → newest within the page).
  pageRows.reverse();
  const oldest = pageRows[0];
  const nextCursor =
    hasMore && oldest
      ? encodeKeysetCursor(oldest.created_at as string | Date, String(oldest.id))
      : null;

  res.json({
    messages: pageRows.map((r) => {
      const isMine = String(r.sender_id) === viewerId;
      const opened = isMine
        ? Boolean(r.view_once_opened_by_peer)
        : Boolean(r.view_once_opened_by_me);
      const mapped = mapMessage(r, id, undefined, {
        viewerId,
        viewOnceOpened: opened,
      });
      if (mapped.senderId === viewerId) {
        return {
          ...mapped,
          status: receiptsOn
            ? receiptForOwnMessage(mapped.createdAt, peerReads)
            : "delivered",
        };
      }
      return mapped;
    }),
    nextCursor,
    hasMore: Boolean(nextCursor),
  });
});

router.post("/conversations/:id/read", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const viewerId = String(req.userId);
  if (!(await assertMember(id, viewerId))) {
    return res.status(403).json({ error: "Not a member of this chat" });
  }
  if (!(await directChatIsOpen(id, viewerId))) {
    return res.status(404).json({ error: "Chat not found" });
  }
  await query(
    `UPDATE conversation_members SET last_read_at = NOW()
     WHERE conversation_id = $1 AND user_id = $2`,
    [id, viewerId],
  );
  const readAt = new Date().toISOString();
  const members = await memberIds(id);
  if (await userReadReceiptsEnabled(viewerId)) {
    emitChatRead({
      conversationId: id,
      userId: viewerId,
      readAt,
      memberIds: members,
    });
  }
  res.json({ ok: true, readAt });
});

/** Clear chat for me only (WhatsApp-style) — peer keeps their history */
router.post("/conversations/:id/clear", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const viewerId = String(req.userId);
  if (!(await assertMember(id, viewerId))) {
    return res.status(403).json({ error: "Not a member of this chat" });
  }
  if (!(await directChatIsOpen(id, viewerId))) {
    return res.status(404).json({ error: "Chat not found" });
  }
  await query(
    `UPDATE conversation_members
     SET cleared_at = NOW(), last_read_at = NOW()
     WHERE conversation_id = $1 AND user_id = $2`,
    [id, viewerId],
  );
  const conversation = await hydrateConversation(id, viewerId);
  res.json({ ok: true, conversation });
});

/**
 * Delete one message:
 * - scope=me → hide only for current user
 * - scope=everyone → sender only; soft-delete for all members
 */
router.delete(
  "/conversations/:id/messages/:messageId",
  requireAuth,
  async (req: AuthRequest, res) => {
    const conversationId = String(req.params.id);
    const messageId = String(req.params.messageId);
    const viewerId = String(req.userId);
    const scope = String(req.query.scope || req.body?.scope || "me").trim();

    if (!(await assertMember(conversationId, viewerId))) {
      return res.status(403).json({ error: "Not a member of this chat" });
    }
    if (!(await directChatIsOpen(conversationId, viewerId))) {
      return res.status(404).json({ error: "Chat not found" });
    }

    const msg = await query<{
      id: string;
      sender_id: string;
      conversation_id: string;
      deleted_for_everyone: boolean | null;
    }>(
      `SELECT id, sender_id, conversation_id, deleted_for_everyone
       FROM messages WHERE id = $1 AND conversation_id = $2`,
      [messageId, conversationId],
    );
    if (!msg.rowCount) return res.status(404).json({ error: "Message not found" });

    const row = msg.rows[0];
    const members = await memberIds(conversationId);

    if (scope === "everyone") {
      if (String(row.sender_id) !== viewerId) {
        return res.status(403).json({ error: "Only the sender can delete for everyone" });
      }
      if (row.deleted_for_everyone) {
        return res.json({ ok: true, scope: "everyone", messageId, alreadyDeleted: true });
      }
      await query(
        `UPDATE messages
         SET deleted_for_everyone = TRUE,
             deleted_at = NOW(),
             body = '',
             attachment_url = NULL,
             attachment_name = NULL,
             attachment_kind = NULL,
             attachment_mime = NULL
         WHERE id = $1`,
        [messageId],
      );
      await query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [
        conversationId,
      ]);
      emitChatMessageDeleted({
        conversationId,
        messageId,
        scope: "everyone",
        memberIds: members,
        deletedBy: viewerId,
      });
      return res.json({ ok: true, scope: "everyone", messageId });
    }

    await query(
      `INSERT INTO message_hides (message_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (message_id, user_id) DO NOTHING`,
      [messageId, viewerId],
    );
    emitChatMessageDeleted({
      conversationId,
      messageId,
      scope: "me",
      memberIds: [viewerId],
      deletedBy: viewerId,
    });
    return res.json({ ok: true, scope: "me", messageId });
  },
);

router.post(
  "/conversations/:id/messages/:messageId/report",
  requireAuth,
  async (req: AuthRequest, res) => {
    const conversationId = String(req.params.id);
    const messageId = String(req.params.messageId);
    const viewerId = String(req.userId);
    if (!(await assertMember(conversationId, viewerId))) {
      return res.status(403).json({ error: "Not a member of this chat" });
    }
    if (!(await directChatIsOpen(conversationId, viewerId))) {
      return res.status(404).json({ error: "Chat not found" });
    }
    const msg = await query<{ id: string; sender_id: string }>(
      `SELECT id, sender_id FROM messages WHERE id = $1 AND conversation_id = $2`,
      [messageId, conversationId],
    );
    if (!msg.rowCount) return res.status(404).json({ error: "Message not found" });
    if (String(msg.rows[0].sender_id) === viewerId) {
      return res.status(400).json({ error: "You cannot report your own message" });
    }
    const reason = String(req.body?.reason || "spam").trim().slice(0, 240) || "spam";
    try {
      await query(
        `INSERT INTO message_reports (id, message_id, user_id, reason)
         VALUES ($1,$2,$3,$4)`,
        [nanoid(), messageId, viewerId, reason],
      );
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === "23505") {
        return res.status(409).json({ error: "You already reported this message" });
      }
      throw err;
    }
    return res.status(201).json({ ok: true, messageId });
  },
);

router.post("/conversations/:id/messages", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const viewerId = String(req.userId);
  const body = String(req.body.body || "").trim();
  const attachmentUrl = canonicalAttachmentUrl(String(req.body.attachmentUrl || "").trim());
  const attachmentName = String(req.body.attachmentName || "").trim().slice(0, 180);
  const attachmentKind = String(req.body.attachmentKind || "").trim();
  const attachmentMime = String(req.body.attachmentMime || "").trim().slice(0, 120);
  const viewOnce = Boolean(req.body.viewOnce);

  if (!body && !attachmentUrl) {
    return res.status(400).json({ error: "Message or file required" });
  }
  if (body.length > 2000) return res.status(400).json({ error: "Message too long" });
  if (attachmentUrl && !UPLOAD_PATH.test(attachmentUrl)) {
    return res.status(400).json({ error: "Invalid attachment" });
  }
  if (
    attachmentUrl &&
    attachmentKind !== "image" &&
    attachmentKind !== "video" &&
    attachmentKind !== "file"
  ) {
    return res.status(400).json({ error: "Invalid attachment type" });
  }
  if (viewOnce && attachmentKind !== "image" && attachmentKind !== "video") {
    return res.status(400).json({ error: "View once is only for photos and videos" });
  }
  if (!(await directChatIsOpen(id, viewerId))) {
    return res.status(404).json({ error: "Chat not found" });
  }
  if (!(await assertMember(id, viewerId))) {
    return res.status(403).json({ error: "Not a member of this chat" });
  }

  const msgId = nanoid();
  await query(
    `INSERT INTO messages (
       id, conversation_id, sender_id, body,
       attachment_url, attachment_name, attachment_kind, attachment_mime, view_once
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      msgId,
      id,
      viewerId,
      body,
      attachmentUrl || null,
      attachmentUrl ? attachmentName || "File" : null,
      attachmentUrl ? attachmentKind : null,
      attachmentUrl ? attachmentMime || null : null,
      viewOnce && Boolean(attachmentUrl),
    ],
  );
  await query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [id]);
  await query(
    `UPDATE conversation_members SET last_read_at = NOW()
     WHERE conversation_id = $1 AND user_id = $2`,
    [id, viewerId],
  );

  const sender = await query(`SELECT name, avatar FROM users WHERE id = $1`, [viewerId]);
  const createdAt = new Date().toISOString();
  const row = {
    id: msgId,
    body,
    attachment_url: attachmentUrl || null,
    attachment_name: attachmentUrl ? attachmentName || "File" : null,
    attachment_kind: attachmentUrl ? attachmentKind : null,
    attachment_mime: attachmentUrl ? attachmentMime || null : null,
    view_once: viewOnce && Boolean(attachmentUrl),
    sender_id: viewerId,
    sender_name: sender.rowCount ? String(sender.rows[0].name || "") : "",
    sender_avatar:
      sender.rowCount && sender.rows[0].avatar ? String(sender.rows[0].avatar) : null,
    created_at: createdAt,
  };

  const members = await memberIds(id);
  // Each member gets a mapped payload (recipients don't receive view-once URLs)
  for (const uid of members) {
    const message = mapMessage(row, id, uid === viewerId ? "delivered" : undefined, {
      viewerId: uid,
      viewOnceOpened: false,
    });
    emitChatMessage({ message, memberIds: [uid] });
  }
  res.status(201).json({
    message: mapMessage(row, id, "delivered", {
      viewerId,
      viewOnceOpened: false,
    }),
  });
});

/** Open a view-once photo/video — one time for non-senders */
router.post(
  "/conversations/:id/messages/:messageId/view-once",
  requireAuth,
  async (req: AuthRequest, res) => {
    const conversationId = String(req.params.id);
    const messageId = String(req.params.messageId);
    const viewerId = String(req.userId);

    if (!(await assertMember(conversationId, viewerId))) {
      return res.status(403).json({ error: "Not a member of this chat" });
    }
    if (!(await directChatIsOpen(conversationId, viewerId))) {
      return res.status(404).json({ error: "Chat not found" });
    }

    const msg = await query<{
      id: string;
      sender_id: string;
      view_once: boolean | null;
      deleted_for_everyone: boolean | null;
      attachment_url: string | null;
      attachment_name: string | null;
      attachment_kind: string | null;
      attachment_mime: string | null;
    }>(
      `SELECT id, sender_id, view_once, deleted_for_everyone,
              attachment_url, attachment_name, attachment_kind, attachment_mime
       FROM messages
       WHERE id = $1 AND conversation_id = $2`,
      [messageId, conversationId],
    );
    if (!msg.rowCount) return res.status(404).json({ error: "Message not found" });
    const row = msg.rows[0];
    if (row.deleted_for_everyone || !row.view_once) {
      return res.status(400).json({ error: "Not a view-once message" });
    }
    if (String(row.sender_id) === viewerId) {
      return res.json({
        ok: true,
        alreadySender: true,
        attachmentUrl: row.attachment_url ? String(row.attachment_url) : null,
        attachmentName: row.attachment_name ? String(row.attachment_name) : null,
        attachmentKind: row.attachment_kind ? String(row.attachment_kind) : null,
        attachmentMime: row.attachment_mime ? String(row.attachment_mime) : null,
      });
    }

    const already = await query(
      `SELECT 1 FROM message_views WHERE message_id = $1 AND user_id = $2`,
      [messageId, viewerId],
    );
    if (already.rowCount) {
      return res.status(410).json({ error: "Already opened", opened: true });
    }
    if (!row.attachment_url) {
      return res.status(410).json({ error: "Media no longer available", opened: true });
    }

    await query(
      `INSERT INTO message_views (message_id, user_id) VALUES ($1, $2)
       ON CONFLICT (message_id, user_id) DO NOTHING`,
      [messageId, viewerId],
    );

    const members = await memberIds(conversationId);
    emitChatViewOnceOpened({
      conversationId,
      messageId,
      openedBy: viewerId,
      memberIds: members,
    });

    res.json({
      ok: true,
      attachmentUrl: String(row.attachment_url),
      attachmentName: row.attachment_name ? String(row.attachment_name) : null,
      attachmentKind: row.attachment_kind ? String(row.attachment_kind) : null,
      attachmentMime: row.attachment_mime ? String(row.attachment_mime) : null,
    });
  },
);

export default router;
