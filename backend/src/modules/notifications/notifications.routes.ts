import { Router } from "express";
import { query } from "../../shared/database/postgres.js";
import {
  appendKeysetDesc,
  decodeKeysetCursor,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";
import { requireAuth, type AuthRequest } from "../../shared/middleware/auth.middleware.js";

const router = Router();

function mapNotification(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    title: String(row.title),
    body: String(row.body || ""),
    href: row.href ? String(row.href) : undefined,
    kind: String(row.kind || "info"),
    readAt: row.read_at ? new Date(String(row.read_at)).toISOString() : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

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
