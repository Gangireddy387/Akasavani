import { Router } from "express";
import { query } from "../../shared/database/postgres.js";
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
  const rows = await query(
    `SELECT * FROM notifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 60`,
    [req.userId],
  );
  const unread = await query(
    `SELECT COUNT(*)::int AS c FROM notifications WHERE user_id = $1 AND read_at IS NULL`,
    [req.userId],
  );
  res.json({
    notifications: rows.rows.map((r) => mapNotification(r)),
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
