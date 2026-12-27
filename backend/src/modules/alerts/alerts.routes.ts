import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import {
  appendKeysetDesc,
  decodeKeysetCursor,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";
import { enqueueDistrictDigest } from "../../shared/notifications/districtDigest.js";
import { emitLocalAlert, notifyDistrictUsers } from "../../shared/realtime/socket.js";
import { toIsoTimestamp } from "../../shared/time/isoTimestamp.js";
import { writeAuditEvent } from "../../shared/audit/writeAuditEvent.js";
import { isManagerRole } from "../admin/admin.moderation.service.js";
import { inAdminScope } from "../../shared/auth/adminScope.js";
import { syncServiceFeedItem } from "../feed/serviceFeedItems.js";

const router = Router();
router.use(publicReadRateLimit);

const ALERT_KINDS = [
  "water",
  "power",
  "exam",
  "strike",
  "weather",
  "traffic",
  "health",
  "general",
] as const;

const PUBLISHERS = new Set(["reporter", "admin", "super_admin", "politician"]);

async function loadAlertActor(userId: string | undefined) {
  if (!userId) return null;
  const actor = await query(`SELECT id, role, district FROM users WHERE id = $1`, [userId]);
  if (!actor.rowCount) return null;
  return {
    id: String(actor.rows[0].id),
    role: String(actor.rows[0].role || ""),
    district: String(actor.rows[0].district || ""),
  };
}

function canMutateAlert(
  actor: { id: string; role: string; district: string },
  alert: Record<string, unknown>,
) {
  if (String(alert.author_id || "") === actor.id) return true;
  return isManagerRole(actor.role) && inAdminScope(actor, alert.district);
}

function mapAlert(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    title: String(row.title),
    body: String(row.body),
    kind: String(row.kind || "general"),
    severity: String(row.severity || "info"),
    location: {
      state: String(row.state),
      district: String(row.district),
      mandal: String(row.mandal || ""),
      village: String(row.village || ""),
    },
    authorId: row.author_id ? String(row.author_id) : null,
    authorName: row.author_name ? String(row.author_name) : null,
    createdAt: toIsoTimestamp(row.created_at),
  };
}

router.get("/", optionalAuth, requireDistrictQuery, async (req: AuthRequest, res) => {
  const district = String(req.query.district || "").trim();
  const mandal = String(req.query.mandal || "").trim();
  const village = String(req.query.village || "").trim();
  const limit = parseLimit(req.query.limit, 40, 80);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (district) {
    params.push(district);
    clauses.push(`LOWER(a.district) = LOWER($${params.length})`);
  }
  if (mandal) {
    params.push(mandal);
    clauses.push(`LOWER(a.mandal) = LOWER($${params.length})`);
  }
  if (village) {
    params.push(village);
    clauses.push(`LOWER(a.village) = LOWER($${params.length})`);
  }
  clauses.push(`COALESCE(a.hidden, false) = false`);

  const keyset = appendKeysetDesc("a.created_at", "a.id", cursorKey, params);
  const where = clauses.length
    ? `WHERE ${clauses.join(" AND ")}${keyset}`
    : keyset
      ? `WHERE TRUE${keyset}`
      : "";
  params.push(limit + 1);
  const rows = await query(
    `SELECT a.*, u.name AS author_name
     FROM local_alerts a
     LEFT JOIN users u ON u.id = a.author_id
     ${where}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const page = pageResult(
    rows.rows.map((r) => mapAlert(r)),
    limit,
    (a) => a.createdAt,
  );
  res.json({
    alerts: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

const createSchema = z.object({
  title: z.string().min(3).max(120),
  body: z.string().min(5).max(2000),
  kind: z.enum(ALERT_KINDS).optional().default("general"),
  severity: z.enum(["info", "warning", "urgent"]).optional().default("info"),
  mandal: z.string().max(80).optional(),
  village: z.string().max(80).optional(),
});

router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  if (!userRes.rowCount) return res.status(404).json({ error: "User not found" });
  const user = userRes.rows[0];
  if (!PUBLISHERS.has(String(user.role))) {
    return res.status(403).json({ error: "Only reporters, politicians, and admins can post alerts" });
  }

  const id = nanoid();
  await query(
    `INSERT INTO local_alerts
      (id, title, body, kind, severity, state, district, mandal, village, author_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      id,
      parsed.data.title.trim(),
      parsed.data.body.trim(),
      parsed.data.kind,
      parsed.data.severity,
      user.state,
      user.district,
      (parsed.data.mandal || user.mandal || "").trim(),
      (parsed.data.village || user.village || "").trim(),
      user.id,
    ],
  );

  const row = await query(
    `SELECT a.*, u.name AS author_name
     FROM local_alerts a
     LEFT JOIN users u ON u.id = a.author_id
     WHERE a.id = $1`,
    [id],
  );
  const alert = mapAlert(row.rows[0]);
  emitLocalAlert(alert);
  await syncServiceFeedItem("alert", id, { created: true });

  const district = String(user.district);
  if (alert.severity === "urgent") {
    // Time-sensitive: notify everyone in the district immediately
    void notifyDistrictUsers({
      district,
      title: `Local alert: ${alert.title}`,
      body: alert.body.slice(0, 140),
      href: "/app/alerts",
      kind: "danger",
    }).catch(() => undefined);
  } else {
    // Batch into district digest with new jobs
    void enqueueDistrictDigest({
      district,
      kind: "alert",
      title: alert.title,
      href: "/app/alerts",
      refId: alert.id,
    }).catch(() => undefined);
  }

  res.status(201).json({ alert });
});

const updateSchema = z.object({
  title: z.string().min(3).max(120),
  body: z.string().min(5).max(2000),
  kind: z.enum(ALERT_KINDS).optional(),
  severity: z.enum(["info", "warning", "urgent"]).optional(),
});

router.patch("/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id || "").trim();
  if (!id) return res.status(400).json({ error: "Alert id required" });

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const existing = await query(`SELECT * FROM local_alerts WHERE id = $1`, [id]);
  if (!existing.rowCount) return res.status(404).json({ error: "Alert not found" });

  const actor = await loadAlertActor(req.userId);
  if (!actor) return res.status(401).json({ error: "Unauthorized" });
  if (!canMutateAlert(actor, existing.rows[0])) {
    return res.status(403).json({ error: "You can only edit your own alerts" });
  }

  const row = existing.rows[0];
  await query(
    `UPDATE local_alerts
     SET title = $2, body = $3, kind = $4, severity = $5
     WHERE id = $1`,
    [
      id,
      parsed.data.title.trim(),
      parsed.data.body.trim(),
      parsed.data.kind || String(row.kind || "general"),
      parsed.data.severity || String(row.severity || "info"),
    ],
  );

  const updated = await query(
    `SELECT a.*, u.name AS author_name
     FROM local_alerts a
     LEFT JOIN users u ON u.id = a.author_id
     WHERE a.id = $1`,
    [id],
  );
  await syncServiceFeedItem("alert", id);
  res.json({ alert: mapAlert(updated.rows[0]) });
});

router.delete("/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id || "").trim();
  const existing = await query(`SELECT * FROM local_alerts WHERE id = $1`, [id]);
  if (!existing.rowCount) return res.status(404).json({ error: "Alert not found" });

  const actor = await loadAlertActor(req.userId);
  if (!actor) return res.status(401).json({ error: "Unauthorized" });
  if (!canMutateAlert(actor, existing.rows[0])) {
    return res.status(403).json({ error: "You can only delete your own alerts" });
  }

  await query(`DELETE FROM local_alerts WHERE id = $1`, [id]);
  await syncServiceFeedItem("alert", id, { district: String(existing.rows[0].district || "") });
  await writeAuditEvent({
    actorId: actor.id,
    action: "alert.delete",
    entityType: "alert",
    entityId: id,
    before: { title: existing.rows[0].title },
    req,
  });
  res.json({ ok: true, id });
});

const reportSchema = z.object({
  reason: z.string().min(3).max(400),
});

router.post("/:id/report", requireAuth, async (req: AuthRequest, res) => {
  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Add a short reason" });
  const id = String(req.params.id || "").trim();
  const existing = await query(
    `SELECT id, author_id, COALESCE(hidden, false) AS hidden FROM local_alerts WHERE id = $1`,
    [id],
  );
  if (!existing.rowCount) return res.status(404).json({ error: "Alert not found" });
  if (Boolean(existing.rows[0].hidden)) {
    return res.status(404).json({ error: "Alert not found" });
  }
  if (String(existing.rows[0].author_id || "") === String(req.userId)) {
    return res.status(400).json({ error: "You cannot report your own alert" });
  }
  try {
    await query(
      `INSERT INTO alert_reports (id, alert_id, user_id, reason)
       VALUES ($1,$2,$3,$4)`,
      [nanoid(), id, req.userId, parsed.data.reason.trim()],
    );
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "23505") {
      return res.status(409).json({ error: "You already reported this alert" });
    }
    throw err;
  }
  res.status(201).json({ ok: true });
});

export default router;
