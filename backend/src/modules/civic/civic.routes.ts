import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { writeAuditEvent } from "../../shared/audit/writeAuditEvent.js";
import { query } from "../../shared/database/postgres.js";
import { inAdminScope } from "../../shared/auth/adminScope.js";
import { mapCivic, mapCivicUpdate } from "../../shared/database/mappers.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import { canonicalizeUploadRef } from "../../shared/security/uploadPath.js";
import {
  appendKeysetDesc,
  decodeKeysetCursor,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";
import { syncServiceFeedItem } from "../feed/serviceFeedItems.js";

const router = Router();
router.use(publicReadRateLimit);

const STATUS_VALUES = ["open", "in_progress", "resolved", "closed"] as const;
const MANAGER_ROLES = new Set(["super_admin", "admin"]);

function normalizeMediaUrls(data: {
  mediaUrl?: string;
  mediaUrls?: string[];
}): string[] {
  const fromList = (data.mediaUrls || [])
    .map((u) => canonicalizeUploadRef(u.trim()))
    .filter(Boolean);
  if (fromList.length) return fromList.slice(0, 6);
  const single = data.mediaUrl?.trim();
  return single ? [canonicalizeUploadRef(single)] : [];
}

/** Admin of the report's district, or a super admin. */
async function managesReport(userId: string | null | undefined, reportDistrict: unknown) {
  if (!userId) return false;
  const actor = await query(`SELECT role, district FROM users WHERE id = $1`, [userId]);
  if (!actor.rowCount) return false;
  const role = String(actor.rows[0].role || "");
  return (
    MANAGER_ROLES.has(role) &&
    inAdminScope({ role, district: actor.rows[0].district }, reportDistrict)
  );
}

async function notifyUser(userId: string, title: string, body: string, href: string) {
  await query(
    `INSERT INTO notifications (id, user_id, title, body, href, kind)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [nanoid(), userId, title, body, href, "civic"],
  ).catch(() => undefined);
  void import("../../shared/notifications/webPush.js").then(({ sendPushToUser }) =>
    sendPushToUser(userId, { title, body, href, tag: "civic" }),
  );
}

async function loadReportRow(id: string) {
  const rows = await query(
    `SELECT r.*, u.name AS reporter_name
     FROM civic_reports r
     LEFT JOIN users u ON u.id = r.user_id
     WHERE r.id = $1`,
    [id],
  );
  return rows.rowCount ? rows.rows[0] : null;
}

async function listUpdates(reportId: string) {
  const rows = await query(
    `SELECT u.*, usr.name AS author_name
     FROM civic_report_updates u
     LEFT JOIN users usr ON usr.id = u.user_id
     WHERE u.report_id = $1
     ORDER BY u.created_at ASC, u.id ASC`,
    [reportId],
  );
  return rows.rows.map((r) => mapCivicUpdate(r));
}

router.get("/", optionalAuth, requireDistrictQuery, async (req: AuthRequest, res) => {
  const { district, status, cursor, limit: limitRaw } = req.query;
  const limit = parseLimit(limitRaw, 40, 100);
  const cursorKey = decodeKeysetCursor(cursor);
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (typeof district === "string" && district.trim()) {
    params.push(district.trim());
    clauses.push(`LOWER(r.district) = LOWER($${params.length})`);
  }
  if (typeof status === "string" && status) {
    params.push(status);
    clauses.push(`r.status = $${params.length}`);
  }

  const keyset = appendKeysetDesc("r.created_at", "r.id", cursorKey, params);
  const where = clauses.length
    ? `WHERE ${clauses.join(" AND ")}${keyset}`
    : keyset
      ? `WHERE TRUE${keyset}`
      : "";
  params.push(limit + 1);
  const rows = await query(
    `SELECT r.*, u.name AS reporter_name
     FROM civic_reports r
     LEFT JOIN users u ON u.id = r.user_id
     ${where}
     ORDER BY r.created_at DESC, r.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const page = pageResult(
    rows.rows.map((r) => mapCivic(r)),
    limit,
    (r) => r.createdAt,
  );
  res.json({
    reports: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

router.get("/mine", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(
    `SELECT r.*, u.name AS reporter_name
     FROM civic_reports r
     LEFT JOIN users u ON u.id = r.user_id
     WHERE r.user_id = $1
     ORDER BY r.created_at DESC, r.id DESC
     LIMIT 100`,
    [req.userId],
  );
  res.json({ reports: rows.rows.map((r) => mapCivic(r)) });
});

const createSchema = z.object({
  category: z.enum(["roads", "water", "electricity", "sanitation", "safety", "other"]),
  title: z.string().min(3),
  description: z.string().min(5),
  mediaUrl: z.string().min(1).optional().or(z.literal("")),
  mediaUrls: z.array(z.string().min(1)).max(6).optional(),
});

router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  if (!userRes.rowCount) return res.status(404).json({ error: "User not found" });
  const user = userRes.rows[0];
  const id = nanoid();
  const mediaUrls = normalizeMediaUrls(parsed.data);
  const mediaUrl = mediaUrls[0] || null;

  await query(
    `INSERT INTO civic_reports
      (id, user_id, category, title, description, media_url, media_urls, state, district, mandal, village, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,'open')`,
    [
      id,
      user.id,
      parsed.data.category,
      parsed.data.title,
      parsed.data.description,
      mediaUrl,
      JSON.stringify(mediaUrls),
      user.state,
      user.district,
      user.mandal,
      user.village,
    ],
  );

  const row = await loadReportRow(id);
  await syncServiceFeedItem("civic", id, { created: true });
  res.status(201).json({ report: mapCivic(row!) });
});

router.get("/:id", optionalAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id || "").trim();
  const row = await loadReportRow(id);
  if (!row) {
    return res.status(404).json({ error: "Report not found" });
  }
  const updates = await listUpdates(id);
  res.json({ report: mapCivic(row), updates });
});

const updateSchema = z.object({
  body: z.string().min(2).max(1000),
  mediaUrl: z.string().min(1).optional().or(z.literal("")),
  mediaUrls: z.array(z.string().min(1)).max(6).optional(),
});

router.post("/:id/updates", requireAuth, async (req: AuthRequest, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Add a short follow-up note" });

  const id = String(req.params.id || "").trim();
  const row = await loadReportRow(id);
  if (!row) {
    return res.status(404).json({ error: "Report not found" });
  }

  const isOwner = String(row.user_id) === String(req.userId);
  const isManager = await managesReport(req.userId, row.district);
  if (!isOwner && !isManager) {
    return res.status(403).json({ error: "Only the reporter or an admin can add a follow-up" });
  }
  if (String(row.status) === "closed" && !isManager) {
    return res.status(400).json({ error: "This report is closed" });
  }

  const mediaUrls = normalizeMediaUrls(parsed.data);
  const updateId = nanoid();
  await query(
    `INSERT INTO civic_report_updates
      (id, report_id, user_id, kind, body, media_url, media_urls)
     VALUES ($1,$2,$3,'note',$4,$5,$6::jsonb)`,
    [
      updateId,
      id,
      req.userId,
      parsed.data.body.trim(),
      mediaUrls[0] || null,
      JSON.stringify(mediaUrls),
    ],
  );

  if (isManager && !isOwner) {
    await notifyUser(
      String(row.user_id),
      "Civic follow-up",
      `An update was posted on “${row.title}”.`,
      "/app/civic",
    );
  }

  const updates = await listUpdates(id);
  const created = updates.find((u) => u.id === updateId);
  res.status(201).json({ update: created, updates, report: mapCivic(row) });
});

const statusSchema = z.object({
  status: z.enum(STATUS_VALUES),
  note: z.string().max(1000).optional(),
});

router.patch("/:id/status", requireAuth, async (req: AuthRequest, res) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid status" });

  const id = String(req.params.id);
  const before = await loadReportRow(id);
  if (!before) return res.status(404).json({ error: "Report not found" });
  if (!(await managesReport(req.userId, before.district))) {
    return res.status(403).json({ error: "Only an admin of this district can change the status" });
  }

  const result = await query(
    `UPDATE civic_reports SET status = $2 WHERE id = $1 RETURNING *`,
    [id, parsed.data.status],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Report not found" });

  const note =
    parsed.data.note?.trim() ||
    `Status changed to ${parsed.data.status.replace("_", " ")}`;
  await query(
    `INSERT INTO civic_report_updates
      (id, report_id, user_id, kind, body, status)
     VALUES ($1,$2,$3,'status',$4,$5)`,
    [nanoid(), id, req.userId, note, parsed.data.status],
  );

  await writeAuditEvent({
    actorId: req.userId,
    action: "civic.status.set",
    entityType: "civic_report",
    entityId: id,
    before: { status: before.status },
    after: { status: parsed.data.status, title: before.title },
    req,
  });

  if (String(before.user_id) !== String(req.userId)) {
    await notifyUser(
      String(before.user_id),
      "Civic report update",
      `“${before.title}” is now ${parsed.data.status.replace("_", " ")}.`,
      "/app/civic",
    );
  }

  const row = await loadReportRow(id);
  await syncServiceFeedItem("civic", id);
  res.json({ report: mapCivic(row!), updates: await listUpdates(id) });
});

export default router;
