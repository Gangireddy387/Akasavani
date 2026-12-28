import { Router } from "express";
import { query } from "../../shared/database/postgres.js";
import {
  appendKeysetDesc,
  decodeKeysetCursor,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";
import {
  requireAuth,
  requireAuthAllowPending,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { nanoid } from "nanoid";
import { z } from "zod";
import { vapidPublicKey } from "../../shared/notifications/webPush.js";
import { fcmConfigured } from "../../shared/notifications/fcmPush.js";
import { toIsoTimestamp } from "../../shared/time/isoTimestamp.js";

const router = Router();

function mapNotification(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    title: String(row.title),
    body: String(row.body || ""),
    href: row.href ? String(row.href) : undefined,
    kind: String(row.kind || "info"),
    readAt: row.read_at ? toIsoTimestamp(row.read_at) : null,
    createdAt: toIsoTimestamp(row.created_at),
  };
}

router.get("/push/vapid", requireAuth, (_req: AuthRequest, res) => {
  res.json({ publicKey: vapidPublicKey(), configured: Boolean(vapidPublicKey()) });
});

router.post("/push/subscribe", requireAuth, async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      endpoint: z.string().url().max(2000),
      keys: z.object({
        p256dh: z.string().min(10).max(200),
        auth: z.string().min(8).max(200),
      }),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid push subscription" });
  }
  await query(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, updated_at)
     VALUES ($1,$2,$3,$4,$5,NOW())
     ON CONFLICT (endpoint) DO UPDATE
       SET user_id = EXCLUDED.user_id,
           p256dh = EXCLUDED.p256dh,
           auth = EXCLUDED.auth,
           updated_at = NOW()`,
    [nanoid(), req.userId, parsed.data.endpoint, parsed.data.keys.p256dh, parsed.data.keys.auth],
  );
  res.json({ ok: true });
});

router.post("/push/unsubscribe", requireAuth, async (req: AuthRequest, res) => {
  const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
  if (endpoint) {
    await query(`DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2`, [
      req.userId,
      endpoint,
    ]);
  } else {
    await query(`DELETE FROM push_subscriptions WHERE user_id = $1`, [req.userId]);
  }
  res.json({ ok: true });
});

const deviceTokenSchema = z.object({
  token: z.string().min(20).max(4096),
  platform: z.enum(["android", "ios"]).default("android"),
});

// Pending accounts register too, so the approval itself can reach the phone.
router.post("/push/device", requireAuthAllowPending, async (req: AuthRequest, res) => {
  const parsed = deviceTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid device token" });
  }
  // A phone can change hands between accounts; the token follows the latest sign-in.
  await query(
    `INSERT INTO device_push_tokens (id, user_id, token, platform, updated_at)
     VALUES ($1,$2,$3,$4,NOW())
     ON CONFLICT (token) DO UPDATE
       SET user_id = EXCLUDED.user_id,
           platform = EXCLUDED.platform,
           updated_at = NOW()`,
    [nanoid(), req.userId, parsed.data.token, parsed.data.platform],
  );
  res.json({ ok: true, configured: fcmConfigured() });
});

router.post("/push/device/unregister", requireAuthAllowPending, async (req: AuthRequest, res) => {
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  if (token) {
    await query(`DELETE FROM device_push_tokens WHERE user_id = $1 AND token = $2`, [
      req.userId,
      token,
    ]);
  } else {
    await query(`DELETE FROM device_push_tokens WHERE user_id = $1`, [req.userId]);
  }
  res.json({ ok: true });
});

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  const limit = parseLimit(req.query.limit, 40, 60);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const params: unknown[] = [req.userId];
  const keyset = appendKeysetDesc("created_at", "id", cursorKey, params);
  params.push(limit + 1);
  const rows = await query(
    `SELECT * FROM notifications
     WHERE user_id = $1${keyset}
     ORDER BY created_at DESC, id DESC
     LIMIT $${params.length}`,
    params,
  );
  const unread = await query(
    `SELECT COUNT(*)::int AS c FROM notifications WHERE user_id = $1 AND read_at IS NULL`,
    [req.userId],
  );
  const page = pageResult(
    rows.rows.map((r) => mapNotification(r)),
    limit,
    (n) => n.createdAt,
  );
  res.json({
    notifications: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
    unreadCount: Number(unread.rows[0]?.c || 0),
  });
});

router.post("/read-all", requireAuth, async (req: AuthRequest, res) => {
  await query(
    `UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL`,
    [req.userId],
  );
  res.json({ ok: true });
});

router.post("/:id/read", requireAuth, async (req: AuthRequest, res) => {
  await query(
    `UPDATE notifications SET read_at = NOW()
     WHERE id = $1 AND user_id = $2 AND read_at IS NULL`,
    [String(req.params.id), req.userId],
  );
  res.json({ ok: true });
});

export default router;
