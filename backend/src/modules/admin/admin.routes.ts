import { Router } from "express";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import { z } from "zod";
import { invalidateFeedCache } from "../../shared/cache/feedCache.js";
import { query } from "../../shared/database/postgres.js";
import { mapJob, mapLiveSession, mapUser } from "../../shared/database/mappers.js";
import { enqueueDistrictDigest } from "../../shared/notifications/districtDigest.js";
import {
  emitJobReviewed,
  emitLiveReviewed,
  emitPostDeleted,
} from "../../shared/realtime/socket.js";
import { recalculateTrustScore } from "../../shared/trust/trustScore.js";
import {
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";

const router = Router();

const MANAGER_ROLES = new Set(["super_admin", "admin"]);
const ASSIGNABLE_ROLES = ["citizen", "reporter", "admin", "politician"] as const;

async function loadActor(userId: string) {
  const res = await query(`SELECT * FROM users WHERE id = $1`, [userId]);
  if (!res.rowCount) return null;
  return mapUser({ ...res.rows[0], joined_circle_ids: [] });
}

async function requireManager(req: AuthRequest, res: import("express").Response) {
  if (!req.userId) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  const actor = await loadActor(req.userId);
  if (!actor || !MANAGER_ROLES.has(actor.role)) {
    res.status(403).json({ error: "Super admin access required" });
    return null;
  }
  return actor;
}

function publicUser(row: Record<string, unknown>) {
  const user = mapUser({ ...row, joined_circle_ids: [] });
  const { passwordHash: _, ...safe } = user;
  return safe;
}

router.get("/users", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const q = String(req.query.q || "").trim();
  const role = String(req.query.role || "").trim();
  const district = String(req.query.district || "").trim();
  const mandal = String(req.query.mandal || "").trim();
  const village = String(req.query.village || "").trim();
  const pendingRole =
    String(req.query.pendingRole || "").trim() === "1" ||
    String(req.query.pendingRole || "").toLowerCase() === "true";
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (q) {
    params.push(`%${q}%`);
    clauses.push(
      `(name ILIKE $${params.length} OR email ILIKE $${params.length} OR phone ILIKE $${params.length})`,
    );
  }
  if (role) {
    params.push(role);
    clauses.push(`role = $${params.length}`);
  }
  if (district) {
    params.push(district);
    clauses.push(`district ILIKE $${params.length}`);
  }
  if (mandal) {
    params.push(mandal);
    clauses.push(`mandal ILIKE $${params.length}`);
  }
  if (village) {
    params.push(village);
    clauses.push(`village ILIKE $${params.length}`);
  }
  if (pendingRole) {
    clauses.push(`role_status = 'pending' AND requested_role IS NOT NULL`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await query(
    `SELECT * FROM users ${where} ORDER BY
       CASE WHEN role_status = 'pending' THEN 0 ELSE 1 END,
       CASE role
         WHEN 'super_admin' THEN 0
         WHEN 'admin' THEN 1
         WHEN 'reporter' THEN 2
         WHEN 'politician' THEN 3
         ELSE 4
       END,
       name ASC
     LIMIT 300`,
    params,
  );

  res.json({ users: rows.rows.map((r) => publicUser(r)) });
});

router.patch("/users/:id/role-request", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const parsed = z
    .object({ action: z.enum(["approve", "reject"]) })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "action must be approve or reject" });
  }

  const targetId = String(req.params.id);
  const targetRes = await query(`SELECT * FROM users WHERE id = $1`, [targetId]);
  if (!targetRes.rowCount) return res.status(404).json({ error: "User not found" });

  const target = targetRes.rows[0];
  if (String(target.role_status) !== "pending" || !target.requested_role) {
    return res.status(400).json({ error: "No pending role request for this user" });
  }

  const requested = String(target.requested_role);
  if (requested !== "reporter" && requested !== "politician") {
    return res.status(400).json({ error: "Invalid requested role" });
  }

  if (parsed.data.action === "approve") {
    await query(
      `UPDATE users
       SET role = $2,
           verified = true,
           verified_locked = true,
           requested_role = NULL,
           role_status = 'approved'
       WHERE id = $1`,
      [targetId, requested],
    );
  } else {
    await query(
      `UPDATE users
       SET requested_role = NULL,
         role_status = 'rejected'
       WHERE id = $1`,
      [targetId],
    );
  }

  await recalculateTrustScore(targetId).catch(() => undefined);
  const updated = await query(`SELECT * FROM users WHERE id = $1`, [targetId]);
  return res.json({ user: publicUser(updated.rows[0]) });
});

/** Recalculate trust score / sync verified badge from activity rules. */
router.post("/users/:id/trust/recompute", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const targetId = String(req.params.id);
  const trust = await recalculateTrustScore(targetId);
  if (!trust) return res.status(404).json({ error: "User not found" });
  const updated = await query(`SELECT * FROM users WHERE id = $1`, [targetId]);
  return res.json({ user: publicUser(updated.rows[0]), trust });
});

/** Manually set verified badge (locks auto rules unless unlocked). */
router.patch("/users/:id/verified", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const parsed = z
    .object({
      verified: z.boolean(),
      locked: z.boolean().optional().default(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "verified boolean required" });
  }
  const targetId = String(req.params.id);
  const result = await query(
    `UPDATE users
     SET verified = $2, verified_locked = $3
     WHERE id = $1
     RETURNING *`,
    [targetId, parsed.data.verified, parsed.data.locked],
  );
  if (!result.rowCount) return res.status(404).json({ error: "User not found" });
  if (!parsed.data.locked) {
    await recalculateTrustScore(targetId).catch(() => undefined);
  }
  const updated = await query(`SELECT * FROM users WHERE id = $1`, [targetId]);
  return res.json({ user: publicUser(updated.rows[0]) });
});

const createReporterSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().trim().email().max(160),
  phone: z.string().max(15).optional().default(""),
  password: z.string().min(6).max(80),
  state: z.string().min(2).max(80).optional(),
  district: z.string().min(2).max(80).optional(),
  mandal: z.string().max(80).optional().default(""),
  village: z.string().max(80).optional().default(""),
  language: z.enum(["en", "te", "hi"]).optional().default("en"),
  role: z.enum(ASSIGNABLE_ROLES).optional().default("reporter"),
});

router.post("/reporters", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const parsed = createReporterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid reporter details" });
  }

  const data = parsed.data;
  if (data.role === "admin" && actor.role !== "super_admin") {
    return res.status(403).json({ error: "Only super admin can create admins" });
  }

  const email = data.email.trim().toLowerCase();
  const phone = (data.phone || "").trim();

  const existing = await query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
  if (existing.rowCount) {
    return res.status(409).json({ error: "Email already registered" });
  }

  if (phone) {
    const phoneTaken = await query(
      `SELECT id FROM users WHERE phone = $1 AND btrim(phone) <> ''`,
      [phone],
    );
    if (phoneTaken.rowCount) {
      return res.status(409).json({ error: "Phone already registered" });
    }
  }

  const id = nanoid();
  const passwordHash = await bcrypt.hash(data.password, 10);
  const state = (data.state || actor.location.state || "Andhra Pradesh").trim();
  const district = (data.district || actor.location.district || "").trim();
  if (!district) {
    return res.status(400).json({ error: "District is required" });
  }

  await query(
    `INSERT INTO users
      (id, name, email, phone, password_hash, state, district, mandal, village, language, verified, verified_locked, role)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,true,$11)`,
    [
      id,
      data.name.trim(),
      email,
      phone,
      passwordHash,
      state,
      district,
      (data.mandal || actor.location.mandal || "").trim(),
      (data.village || actor.location.village || "").trim(),
      data.language,
      data.role,
    ],
  );

  await recalculateTrustScore(id).catch(() => undefined);
  const created = await query(`SELECT * FROM users WHERE id = $1`, [id]);
  return res.status(201).json({ user: publicUser(created.rows[0]) });
});

const roleSchema = z.object({
  role: z.enum(["citizen", "reporter", "admin", "politician"]),
});

router.get("/reports", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const rows = await query(
    `SELECT
       p.id AS post_id,
       p.title,
       p.body,
       p.media_url,
       p.district,
       p.report_count,
       p.hidden,
       p.created_at AS post_created_at,
       u.name AS author_name,
       u.phone AS author_phone,
       (
         SELECT COUNT(*)::int FROM post_reports pr WHERE pr.post_id = p.id
       ) AS reports,
       (
         SELECT pr.reason FROM post_reports pr
         WHERE pr.post_id = p.id
         ORDER BY pr.created_at DESC
         LIMIT 1
       ) AS latest_reason
     FROM posts p
     JOIN users u ON u.id = p.author_id
     WHERE p.report_count > 0 OR EXISTS (
       SELECT 1 FROM post_reports pr WHERE pr.post_id = p.id
     )
     ORDER BY p.report_count DESC, p.created_at DESC
     LIMIT 100`,
  );

  res.json({
    reports: rows.rows.map((r) => ({
      postId: String(r.post_id),
      title: String(r.title),
      body: String(r.body),
      mediaUrl: r.media_url ? String(r.media_url) : null,
      district: String(r.district),
      reportCount: Number(r.report_count || r.reports || 0),
      hidden: Boolean(r.hidden),
      createdAt: new Date(String(r.post_created_at)).toISOString(),
      authorName: String(r.author_name),
      authorPhone: String(r.author_phone),
      latestReason: r.latest_reason ? String(r.latest_reason) : null,
    })),
  });
});

router.post("/posts/:id/hide", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const postId = String(req.params.id);
  const hide = req.body?.hidden !== false;
  const result = await query(
    `UPDATE posts SET hidden = $2 WHERE id = $1 RETURNING id, hidden, title, district`,
    [postId, hide],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Post not found" });
  await invalidateFeedCache(String(result.rows[0].district || ""));
  return res.json({
    ok: true,
    postId: String(result.rows[0].id),
    hidden: Boolean(result.rows[0].hidden),
    title: String(result.rows[0].title),
  });
});

router.delete("/posts/:id", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const postId = String(req.params.id);
  const result = await query(
    `DELETE FROM posts WHERE id = $1 RETURNING id, district`,
    [postId],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Post not found" });
  await invalidateFeedCache(String(result.rows[0].district || ""));
  emitPostDeleted({ postId });
  return res.json({ ok: true, postId });
});

router.patch("/users/:id/role", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid role" });
  }

  const targetId = String(req.params.id);
  if (targetId === actor.id) {
    return res.status(400).json({ error: "Cannot change your own role here" });
  }

  const targetRes = await query(`SELECT * FROM users WHERE id = $1`, [targetId]);
  if (!targetRes.rowCount) return res.status(404).json({ error: "User not found" });

  const target = targetRes.rows[0];
  if (String(target.role) === "super_admin") {
    return res.status(403).json({ error: "Cannot change super admin role" });
  }
  if (parsed.data.role === "admin" && actor.role !== "super_admin") {
    return res.status(403).json({ error: "Only super admin can assign admin" });
  }

  const grantVerified =
    parsed.data.role === "reporter" ||
    parsed.data.role === "admin" ||
    parsed.data.role === "politician";

  await query(
    `UPDATE users
     SET role = $2,
         verified = $3,
         verified_locked = $4,
         requested_role = NULL,
         role_status = 'approved'
     WHERE id = $1`,
    [targetId, parsed.data.role, grantVerified, grantVerified],
  );

  await recalculateTrustScore(targetId).catch(() => undefined);
  const updated = await query(`SELECT * FROM users WHERE id = $1`, [targetId]);
  return res.json({ user: publicUser(updated.rows[0]) });
});

router.get("/jobs", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const status = String(req.query.status || "pending").trim();
  const allowed = new Set(["pending", "approved", "rejected", "all"]);
  const statusFilter = allowed.has(status) ? status : "pending";

  const clauses: string[] = [];
  const params: unknown[] = [];
  if (statusFilter !== "all") {
    params.push(statusFilter);
    clauses.push(`status = $${params.length}`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await query(
    `SELECT j.*, u.name AS poster_name, u.phone AS poster_phone
     FROM jobs j
     LEFT JOIN users u ON u.id = j.posted_by
     ${where}
     ORDER BY j.created_at DESC
     LIMIT 100`,
    params,
  );

  res.json({
    jobs: rows.rows.map((r) => ({
      ...mapJob(r),
      posterName: r.poster_name ? String(r.poster_name) : "",
      posterPhone: r.poster_phone ? String(r.poster_phone) : "",
    })),
  });
});

const jobStatusSchema = z.object({
  status: z.enum(["approved", "rejected", "pending"]),
});

router.patch("/jobs/:id/status", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const parsed = jobStatusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid status" });

  const id = String(req.params.id);
  const result = await query(
    `UPDATE jobs
     SET status = $2, reviewed_by = $3, reviewed_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [id, parsed.data.status, actor.id],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Job not found" });
  const job = mapJob(result.rows[0]);
  emitJobReviewed(job);
  if (parsed.data.status === "approved") {
    void enqueueDistrictDigest({
      district: job.location.district,
      kind: "job",
      title: `${job.title} · ${job.company}`,
      href: "/app/jobs",
      refId: job.id,
    }).catch(() => undefined);
  }
  return res.json({ job });
});

router.get("/live-sessions", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const status = String(req.query.status || "pending").trim();
  const allowed = new Set(["pending", "approved", "rejected", "live", "ended", "cancelled", "all"]);
  const statusFilter = allowed.has(status) ? status : "pending";

  const clauses: string[] = [];
  const params: unknown[] = [];
  if (statusFilter !== "all") {
    params.push(statusFilter);
    clauses.push(`s.status = $${params.length}`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     ${where}
     ORDER BY s.scheduled_at ASC
     LIMIT 100`,
    params,
  );

  res.json({ sessions: rows.rows.map((r) => mapLiveSession(r)) });
});

const liveStatusSchema = z.object({
  status: z.enum(["approved", "rejected", "pending"]),
  reviewNote: z.string().max(500).optional(),
});

router.patch("/live-sessions/:id/status", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const parsed = liveStatusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid status" });

  const id = String(req.params.id);
  const existing = await query(`SELECT * FROM live_sessions WHERE id = $1`, [id]);
  if (!existing.rowCount) return res.status(404).json({ error: "Session not found" });

  const current = mapLiveSession(existing.rows[0]);
  if (current.status === "live" || current.status === "ended") {
    return res.status(400).json({ error: `Cannot change a session that is already ${current.status}` });
  }

  if (parsed.data.status === "approved") {
    const lead = +new Date(current.scheduledAt) - Date.now();
    if (lead < 0) {
      return res.status(400).json({
        error: "Scheduled time has already passed. Ask the host to reschedule.",
      });
    }
  }

  const result = await query(
    `UPDATE live_sessions
     SET status = $2, reviewed_by = $3, reviewed_at = NOW(), review_note = $4
     WHERE id = $1
     RETURNING *`,
    [id, parsed.data.status, actor.id, parsed.data.reviewNote || null],
  );

  const liveRow = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     WHERE s.id = $1`,
    [id],
  );
  const session = mapLiveSession({ ...result.rows[0], ...liveRow.rows[0] });
  emitLiveReviewed(session);
  return res.json({ session });
});

export default router;
