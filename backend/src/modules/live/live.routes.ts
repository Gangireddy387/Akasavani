import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query, withTransaction } from "../../shared/database/postgres.js";
import { mapLiveSession } from "../../shared/database/mappers.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import { canonicalizeUploadRef } from "../../shared/security/uploadPath.js";
import { emitLivePending, emitLiveReviewed } from "../../shared/realtime/socket.js";
import type { LiveSession } from "../../shared/types/models.js";

const router = Router();
router.use(publicReadRateLimit);

/** Politicians must schedule at least 5 minutes ahead */
const MIN_LEAD_MS = 5 * 60 * 1000;
/** Host may start from 10 min before schedule until 3 hours after */
const START_EARLY_MS = 10 * 60 * 1000;
const START_LATE_MS = 3 * 60 * 60 * 1000;

/** Only politicians request scheduled Live / Press meet */
const REQUEST_ROLES = new Set(["politician"]);
const AUTO_APPROVE = new Set<string>();

const createSchema = z.object({
  kind: z.enum(["live", "press_meet"]),
  title: z.string().min(3).max(160),
  description: z.string().max(2000).optional().default(""),
  scheduledAt: z.string().min(8),
});

const startSchema = z.object({
  mediaUrl: z.preprocess(
    (value) => (typeof value === "string" ? canonicalizeUploadRef(value) : value),
    z.string().url().or(z.string().regex(/^\/uploads\/[A-Za-z0-9._-]+$/)),
  ),
});

function withHost(row: Record<string, unknown>): LiveSession {
  return mapLiveSession(row);
}

function sessionForViewer(
  row: Record<string, unknown>,
  viewerId: string | undefined,
  viewerRole: string,
): LiveSession {
  const session = withHost(row);
  const isHost = Boolean(viewerId && session.hostId === viewerId);
  const isAdmin = viewerRole === "admin" || viewerRole === "super_admin";
  if (!isHost && !isAdmin) {
    delete session.hostPhone;
  }
  return session;
}

function canStartNow(session: LiveSession, now = Date.now()) {
  if (session.status !== "approved" && session.status !== "live") return false;
  const at = +new Date(session.scheduledAt);
  return now >= at - START_EARLY_MS && now <= at + START_LATE_MS;
}

router.get("/", optionalAuth, requireDistrictQuery, async (req, res) => {
  const { district, status, kind } = req.query;
  const clauses: string[] = [];
  const params: unknown[] = [];

  const statusFilter = typeof status === "string" && status ? status : "upcoming";
  if (statusFilter === "upcoming") {
    clauses.push(`s.status IN ('approved', 'live')`);
    clauses.push(`s.scheduled_at >= NOW() - INTERVAL '3 hours'`);
  } else if (statusFilter === "all") {
    // Public clients may not scrape every status — keep upcoming/live only
    clauses.push(`s.status IN ('approved', 'live', 'pending')`);
  } else {
    params.push(statusFilter);
    clauses.push(`s.status = $${params.length}`);
  }

  if (typeof district === "string" && district.trim()) {
    params.push(district.trim());
    clauses.push(`LOWER(s.district) = LOWER($${params.length})`);
  }
  if (typeof kind === "string" && (kind === "live" || kind === "press_meet")) {
    params.push(kind);
    clauses.push(`s.kind = $${params.length}`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  // Strip host phone from public list
  const rows = await query(
    `SELECT s.*, u.name AS host_name, NULL AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     ${where}
     ORDER BY
       CASE WHEN s.status = 'live' THEN 0 ELSE 1 END,
       s.scheduled_at ASC
     LIMIT 80`,
    params,
  );
  res.json({ sessions: rows.rows.map((r) => withHost(r)) });
});

router.get("/mine", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     WHERE s.host_id = $1
     ORDER BY s.scheduled_at DESC
     LIMIT 50`,
    [req.userId],
  );
  res.json({ sessions: rows.rows.map((r) => withHost(r)) });
});

router.get("/:id", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     WHERE s.id = $1`,
    [req.params.id],
  );
  if (!rows.rowCount) return res.status(404).json({ error: "Session not found" });
  const viewer = await query<{ role: string }>(`SELECT role FROM users WHERE id = $1`, [
    req.userId,
  ]);
  res.json({
    session: sessionForViewer(
      rows.rows[0],
      req.userId,
      String(viewer.rows[0]?.role || "citizen"),
    ),
  });
});

router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  if (!userRes.rowCount) return res.status(404).json({ error: "User not found" });
  const user = userRes.rows[0];
  const role = String(user.role || "citizen");

  if (!REQUEST_ROLES.has(role)) {
    return res.status(403).json({
      error: "Only politicians (and admins) can schedule Live or Press meet sessions.",
    });
  }

  const scheduled = new Date(parsed.data.scheduledAt);
  if (Number.isNaN(+scheduled)) {
    return res.status(400).json({ error: "Invalid schedule time" });
  }

  const lead = +scheduled - Date.now();
  if (!AUTO_APPROVE.has(role) && lead < MIN_LEAD_MS) {
    return res.status(400).json({
      error: "Schedule at least 5 minutes ahead so admins can review your request.",
      minLeadMinutes: 5,
    });
  }

  const id = nanoid();
  const autoApprove = AUTO_APPROVE.has(role);
  const status = autoApprove ? "approved" : "pending";

  await query(
    `INSERT INTO live_sessions
      (id, host_id, kind, title, description, scheduled_at, status, state, district, mandal, village, reviewed_by, reviewed_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      id,
      user.id,
      parsed.data.kind,
      parsed.data.title.trim(),
      (parsed.data.description || "").trim(),
      scheduled.toISOString(),
      status,
      user.state,
      user.district,
      user.mandal,
      user.village,
      autoApprove ? user.id : null,
      autoApprove ? new Date().toISOString() : null,
    ],
  );

  const row = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     WHERE s.id = $1`,
    [id],
  );
  const session = withHost(row.rows[0]);

  if (session.status === "pending") {
    emitLivePending(session);
  }

  res.status(201).json({
    session,
    message: autoApprove
      ? "Session scheduled and approved"
      : "Request sent to admin — you can go live only after approval, and not sooner than 5 minutes from now.",
  });
});

/** Start an approved session: attach media + publish feed post */
router.post("/:id/start", requireAuth, async (req: AuthRequest, res) => {
  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "mediaUrl is required" });

  const rows = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone, u.role AS host_role, u.language AS host_language
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     WHERE s.id = $1`,
    [req.params.id],
  );
  if (!rows.rowCount) return res.status(404).json({ error: "Session not found" });

  const row = rows.rows[0];
  const session = withHost(row);
  if (session.hostId !== req.userId) {
    return res.status(403).json({ error: "Only the host can start this session" });
  }
  if (session.status === "ended" || session.status === "cancelled" || session.status === "rejected") {
    return res.status(400).json({ error: `Session is ${session.status}` });
  }
  if (session.status === "pending") {
    return res.status(403).json({ error: "Waiting for admin approval before you can go live" });
  }
  if (!canStartNow(session)) {
    return res.status(400).json({
      error: "You can start from 10 minutes before the scheduled time until 3 hours after.",
      scheduledAt: session.scheduledAt,
    });
  }

  const postId = session.postId || nanoid();
  const postType = session.kind === "press_meet" ? "press_meet" : "live";
  const language = String(row.host_language || "en");

  const updated = await withTransaction(async (client) => {
    if (!session.postId) {
      await client.query(
        `INSERT INTO posts
          (id, author_id, circle_id, type, title, body, media_url, state, district, mandal, village, language, verified_local)
         VALUES ($1,$2,NULL,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE)`,
        [
          postId,
          session.hostId,
          postType,
          session.title,
          session.description ||
            (session.kind === "press_meet" ? "Press meet in progress." : "Live from the ground."),
          parsed.data.mediaUrl,
          session.location.state,
          session.location.district,
          session.location.mandal,
          session.location.village,
          language,
        ],
      );
    } else {
      await client.query(`UPDATE posts SET media_url = $2, type = $3 WHERE id = $1`, [
        postId,
        parsed.data.mediaUrl,
        postType,
      ]);
    }

    return client.query(
      `UPDATE live_sessions
       SET status = 'live', media_url = $2, post_id = $3, started_at = COALESCE(started_at, NOW())
       WHERE id = $1
       RETURNING *`,
      [session.id, parsed.data.mediaUrl, postId],
    );
  });

  const liveRow = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     WHERE s.id = $1`,
    [session.id],
  );

  const next = withHost({ ...updated.rows[0], ...liveRow.rows[0] });
  emitLiveReviewed(next);
  res.json({ session: next, postId });
});

router.post("/:id/end", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(`SELECT * FROM live_sessions WHERE id = $1`, [req.params.id]);
  if (!rows.rowCount) return res.status(404).json({ error: "Session not found" });
  const session = mapLiveSession(rows.rows[0]);
  if (session.hostId !== req.userId) {
    return res.status(403).json({ error: "Only the host can end this session" });
  }
  const updated = await query(
    `UPDATE live_sessions SET status = 'ended', ended_at = NOW() WHERE id = $1 RETURNING *`,
    [session.id],
  );
  const liveRow = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     WHERE s.id = $1`,
    [session.id],
  );
  const next = withHost({ ...updated.rows[0], ...liveRow.rows[0] });
  emitLiveReviewed(next);
  res.json({ session: next });
});

router.post("/:id/cancel", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(`SELECT * FROM live_sessions WHERE id = $1`, [req.params.id]);
  if (!rows.rowCount) return res.status(404).json({ error: "Session not found" });
  const session = mapLiveSession(rows.rows[0]);
  if (session.hostId !== req.userId) {
    return res.status(403).json({ error: "Only the host can cancel" });
  }
  if (session.status === "live" || session.status === "ended") {
    return res.status(400).json({ error: "Cannot cancel a session that already started" });
  }
  const updated = await query(
    `UPDATE live_sessions SET status = 'cancelled' WHERE id = $1 RETURNING *`,
    [session.id],
  );
  const liveRow = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     WHERE s.id = $1`,
    [session.id],
  );
  res.json({ session: withHost({ ...updated.rows[0], ...liveRow.rows[0] }) });
});

export default router;
