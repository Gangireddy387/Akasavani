import { Router } from "express";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import { z } from "zod";
import { LOCALES } from "../../shared/types/models.js";
import { writeAuditEvent } from "../../shared/audit/writeAuditEvent.js";
import { query } from "../../shared/database/postgres.js";
import { mapCivic, mapJob, mapLiveSession, mapUser } from "../../shared/database/mappers.js";
import { recalculateTrustScore } from "../../shared/trust/trustScore.js";
import {
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { revokeAllRefreshTokensForUser } from "../../shared/auth/refreshTokens.js";
import {
  denyOutOfScope,
  guardAdminScope,
  inAdminScope,
  scopeSql,
} from "../../shared/auth/adminScope.js";
import {
  deletePost,
  hidePost,
  isManagerRole,
  setJobStatus,
  setLiveSessionStatus,
} from "./admin.moderation.service.js";
import {
  appendKeysetAsc,
  appendKeysetDesc,
  decodeKeysetCursor,
  decodeOpaqueCursor,
  pageOpaqueResult,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";

import { getIdPhotoFile, mapPress, pressIdDir } from "../press/press.service.js";
import { assertAccountCanBeDeleted, deleteUserAccount } from "../auth/deleteAccount.js";
import { syncServiceFeedItem } from "../feed/serviceFeedItems.js";
import { trackServerEvent } from "../../shared/analytics/track.js";
import { sendPushToUser } from "../../shared/notifications/webPush.js";

const router = Router();

function adminLimit(raw: unknown) {
  return parseLimit(raw, 40, 100);
}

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
  if (!actor || !isManagerRole(actor.role)) {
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
  const scoped = scopeSql(actor, "district", params);
  if (scoped) clauses.push(scoped.replace(/^ AND /, ""));
  if (mandal) {
    params.push(mandal);
    clauses.push(`mandal ILIKE $${params.length}`);
  }
  if (village) {
    params.push(village);
    clauses.push(`village ILIKE $${params.length}`);
  }
  if (pendingRole) {
    clauses.push(
      `((role_status = 'pending' AND requested_role IS NOT NULL) OR account_status = 'pending')`,
    );
  }

  const pendingKey = `CASE WHEN account_status = 'pending' OR role_status = 'pending' THEN 0 ELSE 1 END`;
  const roleRank = `CASE role
         WHEN 'super_admin' THEN 0
         WHEN 'admin' THEN 1
         WHEN 'reporter' THEN 2
         WHEN 'politician' THEN 3
         ELSE 4
       END`;
  const cursor = decodeOpaqueCursor(req.query.cursor);
  if (
    cursor &&
    typeof cursor.p === "number" &&
    typeof cursor.r === "number" &&
    typeof cursor.n === "string" &&
    typeof cursor.i === "string"
  ) {
    params.push(cursor.p, cursor.r, cursor.n, cursor.i);
    clauses.push(
      `((${pendingKey}) > $${params.length - 3}
        OR ((${pendingKey}) = $${params.length - 3} AND (${roleRank}) > $${params.length - 2})
        OR ((${pendingKey}) = $${params.length - 3} AND (${roleRank}) = $${params.length - 2} AND name > $${params.length - 1})
        OR ((${pendingKey}) = $${params.length - 3} AND (${roleRank}) = $${params.length - 2} AND name = $${params.length - 1} AND id > $${params.length}))`,
    );
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const limit = adminLimit(req.query.limit);
  params.push(limit + 1);
  const rows = await query(
    `SELECT *, (${pendingKey}) AS pending_key, (${roleRank}) AS role_rank,
       (SELECT to_jsonb(p) FROM press_profiles p WHERE p.user_id = users.id) AS press
     FROM users ${where}
     ORDER BY pending_key ASC, role_rank ASC, name ASC, id ASC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => ({
    ...publicUser(r),
    press: mapPress(r.press as Record<string, unknown> | null),
    pendingKey: Number(r.pending_key ?? 1),
    roleRank: Number(r.role_rank ?? 4),
  }));
  const page = pageOpaqueResult(mapped, limit, (user) => ({
    p: user.pendingKey,
    r: user.roleRank,
    n: user.name,
    i: user.id,
  }));
  res.json({
    users: page.items.map(({ pendingKey: _p, roleRank: _r, ...user }) => user),
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

/** Private ID photo. Never cached, and every view is written to the audit log. */
router.get("/users/:id/press-id-photo", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const targetId = String(req.params.id);
  if (!(await guardAdminScope(actor, "user", targetId, res))) return;
  const file = await getIdPhotoFile(targetId);
  if (!file) return res.status(404).json({ error: "No ID photo for this user" });
  await writeAuditEvent({
    actorId: actor.id,
    action: "user.press_id.view",
    entityType: "user",
    entityId: targetId,
    req,
  });
  res.setHeader("Cache-Control", "private, no-store");
  return res.sendFile(file, { root: pressIdDir, cacheControl: false }, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: "ID photo file is missing" });
  });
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
  if (denyOutOfScope(actor, target.district, res)) return;
  if (String(target.account_status || "approved") !== "approved") {
    return res.status(400).json({ error: "Approve the account before reviewing the role request" });
  }
  if (String(target.role_status) !== "pending" || !target.requested_role) {
    return res.status(400).json({ error: "No pending role request for this user" });
  }

  const requested = String(target.requested_role);
  if (requested !== "reporter" && requested !== "politician") {
    return res.status(400).json({ error: "Invalid requested role" });
  }

  const before = {
    role: target.role,
    requestedRole: target.requested_role,
    roleStatus: target.role_status,
    verified: target.verified,
  };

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

  if (parsed.data.action === "approve") {
    await revokeAllRefreshTokensForUser(targetId);
  }
  await recalculateTrustScore(targetId).catch(() => undefined);
  const updated = await query(`SELECT * FROM users WHERE id = $1`, [targetId]);
  const user = publicUser(updated.rows[0]);
  await writeAuditEvent({
    actorId: actor.id,
    action:
      parsed.data.action === "approve" ? "user.role_request.approve" : "user.role_request.reject",
    entityType: "user",
    entityId: targetId,
    before,
    after: {
      role: user.role,
      requestedRole: null,
      roleStatus: parsed.data.action === "approve" ? "approved" : "rejected",
      verified: user.verified,
    },
    req,
  });
  return res.json({ user });
});

router.patch("/users/:id/account-approval", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  if (actor.role !== "super_admin") {
    return res.status(403).json({ error: "Only a super admin can approve new accounts" });
  }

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
  if (String(target.account_status || "approved") !== "pending") {
    return res.status(400).json({ error: "No pending account approval for this user" });
  }
  if (String(target.role) === "super_admin") {
    return res.status(400).json({ error: "Super admin accounts do not need approval" });
  }

  const nextStatus = parsed.data.action === "approve" ? "approved" : "rejected";
  await query(`UPDATE users SET account_status = $2 WHERE id = $1`, [targetId, nextStatus]);
  if (parsed.data.action === "reject") {
    await revokeAllRefreshTokensForUser(targetId);
  }

  const updated = await query(`SELECT * FROM users WHERE id = $1`, [targetId]);
  const user = publicUser(updated.rows[0]);
  await query(
    `INSERT INTO notifications (id, user_id, title, body, href, kind)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      nanoid(),
      targetId,
      parsed.data.action === "approve" ? "Account approved" : "Account not approved",
      parsed.data.action === "approve"
        ? "A super admin approved your Akasavani account. You can sign in and use the app."
        : "A super admin did not approve your Akasavani account.",
      parsed.data.action === "approve" ? "/app" : "/login",
      "account",
    ],
  ).catch(() => undefined);
  if (parsed.data.action === "approve") {
    void sendPushToUser(targetId, {
      title: "Account approved",
      body: "Your Akasavani account is ready. Open the app to see your local feed.",
      href: "/app",
      tag: "account",
    }).catch(() => undefined);
  }
  const createdAt = Date.parse(String(target.created_at || ""));
  trackServerEvent(
    parsed.data.action === "approve" ? "account_approved" : "account_rejected",
    {
      userId: targetId,
      district: target.district ? String(target.district) : null,
      props: {
        waitMinutes: Number.isFinite(createdAt)
          ? Math.max(0, Math.round((Date.now() - createdAt) / 60_000))
          : null,
      },
    },
  );
  await writeAuditEvent({
    actorId: actor.id,
    action:
      parsed.data.action === "approve" ? "user.account.approve" : "user.account.reject",
    entityType: "user",
    entityId: targetId,
    before: { accountStatus: "pending" },
    after: { accountStatus: nextStatus },
    req,
  });
  return res.json({ user });
});

/** Recalculate trust score / sync verified badge from activity rules. */
router.post("/users/:id/trust/recompute", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const targetId = String(req.params.id);
  if (!(await guardAdminScope(actor, "user", targetId, res))) return;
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
  const prior = await query(
    `SELECT verified, verified_locked, role, district FROM users WHERE id = $1`,
    [targetId],
  );
  if (!prior.rowCount) return res.status(404).json({ error: "User not found" });
  if (denyOutOfScope(actor, prior.rows[0].district, res)) return;
  const targetRole = String(prior.rows[0].role);
  if (targetRole === "super_admin" || (targetRole === "admin" && actor.role !== "super_admin")) {
    return res.status(403).json({ error: "Only super admin can change an admin's badge" });
  }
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
  const user = publicUser(updated.rows[0]);
  await writeAuditEvent({
    actorId: actor.id,
    action: "user.verified.set",
    entityType: "user",
    entityId: targetId,
    before: {
      verified: prior.rows[0].verified,
      verifiedLocked: prior.rows[0].verified_locked,
    },
    after: { verified: user.verified, verifiedLocked: parsed.data.locked },
    req,
  });
  return res.json({ user });
});

const createReporterSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().trim().email().max(160),
  phone: z.string().max(15).optional().default(""),
  password: z.string().min(8).max(80),
  state: z.string().min(2).max(80).optional(),
  district: z.string().min(2).max(80).optional(),
  mandal: z.string().max(80).optional().default(""),
  village: z.string().max(80).optional().default(""),
  language: z.enum(LOCALES).optional().default("en"),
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
  if (!inAdminScope(actor, district)) {
    return res.status(403).json({ error: "Admins can only add accounts in their own district" });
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
  const user = publicUser(created.rows[0]);
  await writeAuditEvent({
    actorId: actor.id,
    action: "user.create",
    entityType: "user",
    entityId: id,
    after: { role: user.role, email: user.email, district: user.location?.district },
    req,
  });
  return res.status(201).json({ user });
});

const roleSchema = z.object({
  role: z.enum(["citizen", "reporter", "admin", "politician"]),
});

/** Posts the filter held (and nobody has restored) sort above everything user-reported. */
const REPORT_RANK = `(COALESCE(p.report_count, 0) + CASE WHEN p.auto_flag IS NOT NULL THEN 100000 ELSE 0 END)`;

router.get("/reports", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const limit = adminLimit(req.query.limit);
  const cursor = decodeOpaqueCursor(req.query.cursor);
  const params: unknown[] = [];
  let cursorSql = "";
  if (
    cursor &&
    typeof cursor.c === "number" &&
    typeof cursor.t === "string" &&
    typeof cursor.i === "string"
  ) {
    params.push(cursor.c, cursor.t, cursor.i);
    cursorSql = ` AND (
      ${REPORT_RANK} < $1
      OR (${REPORT_RANK} = $1 AND p.created_at < $2::timestamptz)
      OR (${REPORT_RANK} = $1 AND p.created_at = $2::timestamptz AND p.id < $3)
    )`;
  }
  const scoped = scopeSql(actor, "p.district", params);
  params.push(limit + 1);
  const rows = await query(
    `SELECT
       p.id AS post_id,
       p.title,
       p.body,
       p.media_url,
       p.district,
       p.report_count,
       p.auto_flag,
       ${REPORT_RANK} AS report_rank,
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
     WHERE (p.report_count > 0 OR p.auto_flag IS NOT NULL OR EXISTS (
       SELECT 1 FROM post_reports pr WHERE pr.post_id = p.id
     ))${cursorSql}${scoped}
     ORDER BY ${REPORT_RANK} DESC, p.created_at DESC, p.id DESC
     LIMIT $${params.length}`,
    params,
  );

  const mapped = rows.rows.map((r) => ({
    id: String(r.post_id),
    postId: String(r.post_id),
    title: String(r.title),
    body: String(r.body),
    mediaUrl: r.media_url ? String(r.media_url) : null,
    district: String(r.district),
    reportCount: Number(r.report_count || r.reports || 0),
    rank: Number(r.report_rank || 0),
    autoFlag: r.auto_flag ? String(r.auto_flag) : null,
    hidden: Boolean(r.hidden),
    createdAt: new Date(String(r.post_created_at)).toISOString(),
    authorName: String(r.author_name),
    authorPhone: String(r.author_phone),
    latestReason: r.latest_reason ? String(r.latest_reason) : null,
  }));
  const page = pageOpaqueResult(mapped, limit, (row) => ({
    c: row.rank,
    t: row.createdAt,
    i: row.id,
  }));
  res.json({
    reports: page.items.map(({ id: _id, rank: _rank, ...report }) => report),
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

router.get("/appeals", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const limit = adminLimit(req.query.limit);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const params: unknown[] = [];
  const keyset = appendKeysetDesc("a.created_at", "a.id", cursorKey, params);
  const scoped = scopeSql(actor, "p.district", params);
  params.push(limit + 1);
  const rows = await query(
    `SELECT a.*, p.title, u.name AS author_name
     FROM moderation_appeals a
     JOIN posts p ON p.id = a.post_id
     JOIN users u ON u.id = a.user_id
     WHERE a.status = 'pending'${keyset}${scoped}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => ({
    id: String(r.id),
    postId: String(r.post_id),
    title: String(r.title),
    body: String(r.body),
    authorName: String(r.author_name),
    createdAt: new Date(String(r.created_at)).toISOString(),
  }));
  const page = pageResult(mapped, limit, (row) => row.createdAt);
  res.json({
    appeals: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

const appealReviewSchema = z.object({
  action: z.enum(["accept", "reject"]),
});

router.patch("/appeals/:id", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const parsed = appealReviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid action" });
  const id = String(req.params.id);
  const appeal = await query(`SELECT * FROM moderation_appeals WHERE id = $1`, [id]);
  if (!appeal.rowCount) return res.status(404).json({ error: "Appeal not found" });
  if (!(await guardAdminScope(actor, "appeal", id, res))) return;
  const status = parsed.data.action === "accept" ? "accepted" : "rejected";
  await query(
    `UPDATE moderation_appeals
     SET status = $2, reviewed_at = NOW(), reviewed_by = $3
     WHERE id = $1`,
    [id, status, actor.id],
  );
  if (parsed.data.action === "accept") {
    await hidePost(String(appeal.rows[0].post_id), false);
  }
  await writeAuditEvent({
    actorId: actor.id,
    action: `appeal.${parsed.data.action}`,
    entityType: "moderation_appeal",
    entityId: id,
    after: { status, postId: appeal.rows[0].post_id },
    req,
  });
  res.json({ ok: true, status });
});

router.post("/posts/:id/hide", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const postId = String(req.params.id);
  if (!(await guardAdminScope(actor, "post", postId, res))) return;
  const hide = req.body?.hidden !== false;
  const result = await hidePost(postId, hide);
  if (!result) return res.status(404).json({ error: "Post not found" });
  await writeAuditEvent({
    actorId: actor.id,
    action: hide ? "post.hide" : "post.unhide",
    entityType: "post",
    entityId: postId,
    after: result,
    req,
  });
  return res.json({
    ok: true,
    postId: result.postId,
    hidden: result.hidden,
    title: result.title,
  });
});

router.delete("/posts/:id", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const postId = String(req.params.id);
  if (!(await guardAdminScope(actor, "post", postId, res))) return;
  const result = await deletePost(postId);
  if (!result) return res.status(404).json({ error: "Post not found" });
  await writeAuditEvent({
    actorId: actor.id,
    action: "post.delete",
    entityType: "post",
    entityId: postId,
    before: {
      title: result.title,
      district: result.district,
    },
    req,
  });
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
  if (denyOutOfScope(actor, target.district, res)) return;
  if (String(target.role) === "admin" && actor.role !== "super_admin") {
    return res.status(403).json({ error: "Only super admin can change an admin's role" });
  }
  if (parsed.data.role === "admin" && actor.role !== "super_admin") {
    return res.status(403).json({ error: "Only super admin can assign admin" });
  }

  const grantVerified =
    parsed.data.role === "reporter" ||
    parsed.data.role === "admin" ||
    parsed.data.role === "politician";

  const before = { role: target.role, verified: target.verified };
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
  await revokeAllRefreshTokensForUser(targetId);

  await recalculateTrustScore(targetId).catch(() => undefined);
  const updated = await query(`SELECT * FROM users WHERE id = $1`, [targetId]);
  const user = publicUser(updated.rows[0]);
  await writeAuditEvent({
    actorId: actor.id,
    action: "user.role.set",
    entityType: "user",
    entityId: targetId,
    before,
    after: { role: user.role, verified: user.verified },
    req,
  });
  return res.json({ user });
});

router.get("/civic", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const status = String(req.query.status || "open").trim();
  const allowed = new Set(["open", "in_progress", "resolved", "closed", "all"]);
  const statusFilter = allowed.has(status) ? status : "open";
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (statusFilter !== "all") {
    params.push(statusFilter);
    clauses.push(`r.status = $${params.length}`);
  }
  const scoped = scopeSql(actor, "r.district", params);
  if (scoped) clauses.push(scoped.replace(/^ AND /, ""));
  const limit = adminLimit(req.query.limit);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const keyset = appendKeysetDesc("r.created_at", "r.id", cursorKey, params);
  if (keyset) {
    clauses.push(keyset.replace(/^ AND /, ""));
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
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
    (row) => row.createdAt,
  );
  res.json({
    reports: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

router.get("/classifieds", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;

  const status = String(req.query.status || "pending").trim();
  const allowed = new Set(["pending", "approved", "rejected", "all"]);
  const statusFilter = allowed.has(status) ? status : "pending";
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (statusFilter !== "all") {
    params.push(statusFilter);
    clauses.push(`c.status = $${params.length}`);
  }
  const scoped = scopeSql(actor, "c.district", params);
  if (scoped) clauses.push(scoped.replace(/^ AND /, ""));
  const limit = adminLimit(req.query.limit);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const keyset = appendKeysetDesc("c.created_at", "c.id", cursorKey, params);
  if (keyset) clauses.push(keyset.replace(/^ AND /, ""));
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  params.push(limit + 1);
  const rows = await query(
    `SELECT c.*, u.name AS poster_name, u.phone AS poster_phone
     FROM classifieds c
     LEFT JOIN users u ON u.id = c.posted_by
     ${where}
     ORDER BY c.created_at DESC, c.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    price: r.price ? String(r.price) : undefined,
    category: String(r.category || "general"),
    description: String(r.description),
    status: String(r.status || "pending"),
    posterName: r.poster_name ? String(r.poster_name) : "",
    posterPhone: r.poster_phone ? String(r.poster_phone) : "",
    location: {
      district: String(r.district),
      mandal: String(r.mandal || ""),
      village: String(r.village || ""),
    },
    createdAt: new Date(String(r.created_at)).toISOString(),
  }));
  const page = pageResult(mapped, limit, (row) => row.createdAt);
  res.json({
    classifieds: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

router.get("/classified-reports", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const limit = adminLimit(req.query.limit);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const params: unknown[] = [];
  const keyset = appendKeysetDesc("r.created_at", "r.id", cursorKey, params);
  const scoped = scopeSql(actor, "c.district", params);
  params.push(limit + 1);
  const rows = await query(
    `SELECT r.id, r.reason, r.created_at, c.id AS listing_id, c.title, c.status,
            reporter.name AS reporter_name, poster.name AS poster_name
     FROM classified_reports r
     JOIN classifieds c ON c.id = r.listing_id
     LEFT JOIN users reporter ON reporter.id = r.user_id
     LEFT JOIN users poster ON poster.id = c.posted_by
     WHERE TRUE${keyset}${scoped}
     ORDER BY r.created_at DESC, r.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => ({
    id: String(r.id),
    reason: String(r.reason || ""),
    createdAt: new Date(String(r.created_at)).toISOString(),
    listingId: String(r.listing_id),
    title: String(r.title),
    status: String(r.status),
    reporterName: r.reporter_name ? String(r.reporter_name) : "",
    posterName: r.poster_name ? String(r.poster_name) : "",
  }));
  const page = pageResult(mapped, limit, (row) => row.createdAt);
  res.json({
    reports: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

const classifiedStatusSchema = z.object({
  status: z.enum(["approved", "rejected", "pending"]),
});

router.patch("/classifieds/:id/status", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const parsed = classifiedStatusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid status" });
  const id = String(req.params.id);
  const before = await query(
    `SELECT id, title, status, posted_by, district FROM classifieds WHERE id = $1`,
    [id],
  );
  if (!before.rowCount) return res.status(404).json({ error: "Listing not found" });
  if (denyOutOfScope(actor, before.rows[0].district, res)) return;
  const result = await query(
    `UPDATE classifieds SET status = $2 WHERE id = $1 RETURNING *`,
    [id, parsed.data.status],
  );
  await syncServiceFeedItem("classified", id, {
    created: String(before.rows[0].status) !== "approved",
    district: String(before.rows[0].district || ""),
  });
  await writeAuditEvent({
    actorId: actor.id,
    action: "classified.status.set",
    entityType: "classified",
    entityId: id,
    before: { status: before.rows[0].status },
    after: { status: parsed.data.status, title: before.rows[0].title },
    req,
  });
  const posterId = String(before.rows[0].posted_by || "");
  if (posterId) {
    await query(
      `INSERT INTO notifications (id, user_id, title, body, href, kind)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        nanoid(),
        posterId,
        "Classified listing update",
        `“${before.rows[0].title}” was ${parsed.data.status}.`,
        "/app/classifieds",
        "classified",
      ],
    ).catch(() => undefined);
    void import("../../shared/notifications/webPush.js").then(({ sendPushToUser }) =>
      sendPushToUser(posterId, {
        title: "Classified listing update",
        body: `“${before.rows[0].title}” was ${parsed.data.status}.`,
        href: "/app/classifieds",
        tag: "classified",
      }),
    );
  }
  res.json({
    classified: {
      id: String(result.rows[0].id),
      title: String(result.rows[0].title),
      status: String(result.rows[0].status),
    },
  });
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
    clauses.push(`j.status = $${params.length}`);
  }
  const scoped = scopeSql(actor, "j.district", params);
  if (scoped) clauses.push(scoped.replace(/^ AND /, ""));
  const limit = adminLimit(req.query.limit);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const keyset = appendKeysetDesc("j.created_at", "j.id", cursorKey, params);
  if (keyset) clauses.push(keyset.replace(/^ AND /, ""));
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  params.push(limit + 1);
  const rows = await query(
    `SELECT j.*, u.name AS poster_name, u.phone AS poster_phone
     FROM jobs j
     LEFT JOIN users u ON u.id = j.posted_by
     ${where}
     ORDER BY j.created_at DESC, j.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => ({
    ...mapJob(r),
    posterName: r.poster_name ? String(r.poster_name) : "",
    posterPhone: r.poster_phone ? String(r.poster_phone) : "",
  }));
  const page = pageResult(mapped, limit, (row) => row.createdAt);
  res.json({
    jobs: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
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
  if (!(await guardAdminScope(actor, "job", id, res))) return;
  const result = await setJobStatus(id, parsed.data.status, actor.id);
  if (!result) return res.status(404).json({ error: "Job not found" });
  await writeAuditEvent({
    actorId: actor.id,
    action: "job.status.set",
    entityType: "job",
    entityId: id,
    before: { status: result.beforeStatus },
    after: { status: result.job.status, title: result.job.title },
    req,
  });
  return res.json({ job: result.job });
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
  const scoped = scopeSql(actor, "s.district", params);
  if (scoped) clauses.push(scoped.replace(/^ AND /, ""));
  const limit = adminLimit(req.query.limit);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const keyset = appendKeysetAsc("s.scheduled_at", "s.id", cursorKey, params);
  if (keyset) clauses.push(keyset.replace(/^ AND /, ""));
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  params.push(limit + 1);
  const rows = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     ${where}
     ORDER BY s.scheduled_at ASC, s.id ASC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => mapLiveSession(r));
  const page = pageResult(mapped, limit, (row) => row.scheduledAt);
  res.json({
    sessions: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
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
  if (!(await guardAdminScope(actor, "live_session", id, res))) return;
  const result = await setLiveSessionStatus(
    id,
    parsed.data.status,
    actor.id,
    parsed.data.reviewNote,
  );
  if (!result) return res.status(404).json({ error: "Session not found" });
  if ("error" in result) return res.status(400).json({ error: result.error });

  await writeAuditEvent({
    actorId: actor.id,
    action: "live_session.status.set",
    entityType: "live_session",
    entityId: id,
    before: { status: result.beforeStatus },
    after: {
      status: result.session.status,
      title: result.session.title,
      reviewNote: parsed.data.reviewNote || null,
    },
    req,
  });
  return res.json({ session: result.session });
});

router.get("/alerts", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const limit = adminLimit(req.query.limit);
  const cursor = decodeOpaqueCursor(req.query.cursor);
  const params: unknown[] = [];
  let cursorSql = "";
  if (
    cursor &&
    typeof cursor.c === "number" &&
    typeof cursor.t === "string" &&
    typeof cursor.i === "string"
  ) {
    params.push(cursor.c, cursor.t, cursor.i);
    cursorSql = ` AND (
      COALESCE(rep.report_count, 0) < $1
      OR (COALESCE(rep.report_count, 0) = $1 AND a.created_at < $2::timestamptz)
      OR (COALESCE(rep.report_count, 0) = $1 AND a.created_at = $2::timestamptz AND a.id < $3)
    )`;
  }
  const scoped = scopeSql(actor, "a.district", params);
  params.push(limit + 1);
  const rows = await query(
    `SELECT a.*, u.name AS author_name,
            COALESCE(rep.report_count, 0)::int AS report_count
     FROM local_alerts a
     LEFT JOIN users u ON u.id = a.author_id
     LEFT JOIN (
       SELECT alert_id, COUNT(*)::int AS report_count
       FROM alert_reports
       GROUP BY alert_id
     ) rep ON rep.alert_id = a.id
     WHERE TRUE${cursorSql}${scoped}
     ORDER BY COALESCE(rep.report_count, 0) DESC, a.created_at DESC, a.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    body: String(r.body),
    kind: String(r.kind || "general"),
    severity: String(r.severity || "info"),
    hidden: Boolean(r.hidden),
    reportCount: Number(r.report_count || 0),
    authorName: r.author_name ? String(r.author_name) : "",
    location: {
      district: String(r.district),
      mandal: String(r.mandal || ""),
      village: String(r.village || ""),
    },
    createdAt: new Date(String(r.created_at)).toISOString(),
  }));
  const page = pageOpaqueResult(mapped, limit, (row) => ({
    c: row.reportCount,
    t: row.createdAt,
    i: row.id,
  }));
  res.json({
    alerts: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

router.patch("/alerts/:id/hidden", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const hidden = Boolean(req.body?.hidden);
  const id = String(req.params.id);
  const prior = await query(
    `SELECT id, title, hidden, district FROM local_alerts WHERE id = $1`,
    [id],
  );
  if (!prior.rowCount) return res.status(404).json({ error: "Alert not found" });
  if (denyOutOfScope(actor, prior.rows[0].district, res)) return;
  await query(`UPDATE local_alerts SET hidden = $2 WHERE id = $1`, [id, hidden]);
  await syncServiceFeedItem("alert", id, {
    created: !hidden,
    district: String(prior.rows[0].district || ""),
  });
  await writeAuditEvent({
    actorId: actor.id,
    action: hidden ? "alert.hide" : "alert.unhide",
    entityType: "alert",
    entityId: id,
    before: { hidden: Boolean(prior.rows[0].hidden), title: prior.rows[0].title },
    after: { hidden },
    req,
  });
  return res.json({ ok: true, id, hidden });
});

router.delete("/alerts/:id", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const id = String(req.params.id);
  const prior = await query(`SELECT id, title, district FROM local_alerts WHERE id = $1`, [id]);
  if (!prior.rowCount) return res.status(404).json({ error: "Alert not found" });
  if (denyOutOfScope(actor, prior.rows[0].district, res)) return;
  await query(`DELETE FROM local_alerts WHERE id = $1`, [id]);
  await syncServiceFeedItem("alert", id, { district: String(prior.rows[0].district || "") });
  await writeAuditEvent({
    actorId: actor.id,
    action: "alert.delete",
    entityType: "alert",
    entityId: id,
    before: { title: prior.rows[0].title },
    req,
  });
  return res.json({ ok: true, id });
});

router.get("/circles", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const limit = adminLimit(req.query.limit);
  const cursor = decodeOpaqueCursor(req.query.cursor);
  const params: unknown[] = [];
  let cursorSql = "";
  if (
    cursor &&
    typeof cursor.m === "number" &&
    typeof cursor.n === "string" &&
    typeof cursor.i === "string"
  ) {
    params.push(cursor.m, cursor.n, cursor.i);
    cursorSql = ` AND (
      c.member_count < $1
      OR (c.member_count = $1 AND c.name > $2)
      OR (c.member_count = $1 AND c.name = $2 AND c.id > $3)
    )`;
  }
  const scoped = scopeSql(actor, "u.district", params);
  params.push(limit + 1);
  const rows = await query(
    `SELECT c.*, u.name AS owner_name
     FROM circles c
     LEFT JOIN users u ON u.id = c.owner_id
     WHERE TRUE${cursorSql}${scoped}
     ORDER BY c.member_count DESC, c.name ASC, c.id ASC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    description: String(r.description || ""),
    category: String(r.category || "community"),
    memberCount: Number(r.member_count || 0),
    verified: Boolean(r.verified),
    hidden: Boolean(r.hidden),
    region: String(r.region || ""),
    ownerName: r.owner_name ? String(r.owner_name) : "",
  }));
  const page = pageOpaqueResult(mapped, limit, (row) => ({
    m: row.memberCount,
    n: row.name,
    i: row.id,
  }));
  res.json({
    circles: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

router.patch("/circles/:id", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const parsed = z
    .object({
      verified: z.boolean().optional(),
      hidden: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success || (parsed.data.verified === undefined && parsed.data.hidden === undefined)) {
    return res.status(400).json({ error: "verified or hidden is required" });
  }
  const id = String(req.params.id);
  const prior = await query(`SELECT * FROM circles WHERE id = $1`, [id]);
  if (!prior.rowCount) return res.status(404).json({ error: "Circle not found" });
  if (!(await guardAdminScope(actor, "circle", id, res))) return;
  const nextVerified =
    parsed.data.verified === undefined ? Boolean(prior.rows[0].verified) : parsed.data.verified;
  const nextHidden =
    parsed.data.hidden === undefined ? Boolean(prior.rows[0].hidden) : parsed.data.hidden;
  await query(`UPDATE circles SET verified = $2, hidden = $3 WHERE id = $1`, [
    id,
    nextVerified,
    nextHidden,
  ]);
  await writeAuditEvent({
    actorId: actor.id,
    action: "circle.moderate",
    entityType: "circle",
    entityId: id,
    before: {
      verified: Boolean(prior.rows[0].verified),
      hidden: Boolean(prior.rows[0].hidden),
      name: prior.rows[0].name,
    },
    after: { verified: nextVerified, hidden: nextHidden },
    req,
  });
  return res.json({ ok: true, id, verified: nextVerified, hidden: nextHidden });
});

router.get("/chat-reports", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const limit = adminLimit(req.query.limit);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const params: unknown[] = [];
  const keyset = appendKeysetDesc("r.created_at", "r.id", cursorKey, params);
  const scoped = scopeSql(actor, "sender.district", params);
  params.push(limit + 1);
  const rows = await query(
    `SELECT r.id, r.reason, r.created_at, r.message_id, r.user_id AS reporter_id,
            m.body, m.conversation_id, m.deleted_for_everyone, m.sender_id,
            reporter.name AS reporter_name, sender.name AS sender_name
     FROM message_reports r
     JOIN messages m ON m.id = r.message_id
     LEFT JOIN users reporter ON reporter.id = r.user_id
     LEFT JOIN users sender ON sender.id = m.sender_id
     WHERE TRUE${keyset}${scoped}
     ORDER BY r.created_at DESC, r.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => ({
    id: String(r.id),
    reason: String(r.reason || ""),
    messageId: String(r.message_id),
    conversationId: String(r.conversation_id),
    body: Boolean(r.deleted_for_everyone) ? "" : String(r.body || ""),
    deleted: Boolean(r.deleted_for_everyone),
    reporterName: r.reporter_name ? String(r.reporter_name) : "",
    senderName: r.sender_name ? String(r.sender_name) : "",
    createdAt: new Date(String(r.created_at)).toISOString(),
  }));
  const page = pageResult(mapped, limit, (row) => row.createdAt);
  res.json({
    reports: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

router.post("/chat-reports/:id/hide", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const reportId = String(req.params.id);
  const found = await query(
    `SELECT r.id, r.message_id, m.conversation_id, m.deleted_for_everyone
     FROM message_reports r
     JOIN messages m ON m.id = r.message_id
     WHERE r.id = $1`,
    [reportId],
  );
  if (!found.rowCount) return res.status(404).json({ error: "Report not found" });
  if (!(await guardAdminScope(actor, "chat_report", reportId, res))) return;
  const messageId = String(found.rows[0].message_id);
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
  await writeAuditEvent({
    actorId: actor.id,
    action: "chat.message.hide",
    entityType: "message",
    entityId: messageId,
    before: { reportId, conversationId: found.rows[0].conversation_id },
    after: { deletedForEveryone: true },
    req,
  });
  return res.json({ ok: true, messageId });
});

router.patch("/users/:id/ban", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const parsed = z
    .object({
      banned: z.boolean(),
      reason: z.string().max(240).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "banned boolean required" });
  const targetId = String(req.params.id);
  if (targetId === actor.id) {
    return res.status(400).json({ error: "Cannot ban your own account" });
  }
  const prior = await query(`SELECT id, name, role, banned, district FROM users WHERE id = $1`, [
    targetId,
  ]);
  if (!prior.rowCount) return res.status(404).json({ error: "User not found" });
  if (String(prior.rows[0].role) === "super_admin") {
    return res.status(403).json({ error: "Cannot ban a super admin" });
  }
  if (denyOutOfScope(actor, prior.rows[0].district, res)) return;
  if (String(prior.rows[0].role) === "admin" && actor.role !== "super_admin") {
    return res.status(403).json({ error: "Only super admin can ban an admin" });
  }
  const banned = parsed.data.banned;
  const reason = banned ? String(parsed.data.reason || "Banned by admin").trim() : null;
  await query(
    `UPDATE users
     SET banned = $2,
         banned_reason = $3,
         banned_at = CASE WHEN $2 THEN NOW() ELSE NULL END
     WHERE id = $1`,
    [targetId, banned, reason],
  );
  if (banned) await revokeAllRefreshTokensForUser(targetId);
  const updated = await query(`SELECT * FROM users WHERE id = $1`, [targetId]);
  await writeAuditEvent({
    actorId: actor.id,
    action: banned ? "user.ban" : "user.unban",
    entityType: "user",
    entityId: targetId,
    before: { banned: Boolean(prior.rows[0].banned), name: prior.rows[0].name },
    after: { banned, reason },
    req,
  });
  return res.json({ user: publicUser(updated.rows[0]) });
});

router.delete("/users/:id", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  if (actor.role !== "super_admin") {
    return res.status(403).json({ error: "Only super admin can delete accounts" });
  }
  const parsed = z.object({ confirm: z.literal("DELETE") }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Type DELETE to confirm account removal" });
  }
  const targetId = String(req.params.id);
  if (targetId === actor.id) {
    return res.status(400).json({ error: "Delete your own account from Profile" });
  }
  const prior = await query(`SELECT id, name, email, role FROM users WHERE id = $1`, [targetId]);
  if (!prior.rowCount) return res.status(404).json({ error: "User not found" });
  try {
    await assertAccountCanBeDeleted(targetId, String(prior.rows[0].role || ""));
  } catch (err) {
    const status = Number((err as { status?: number }).status) || 409;
    return res.status(status).json({ error: err instanceof Error ? err.message : "Could not delete account" });
  }
  await revokeAllRefreshTokensForUser(targetId);
  const removed = await deleteUserAccount(targetId);
  if (!removed) return res.status(404).json({ error: "User not found" });
  await writeAuditEvent({
    actorId: actor.id,
    action: "user.delete",
    entityType: "user",
    entityId: targetId,
    before: {
      name: prior.rows[0].name,
      email: prior.rows[0].email,
      role: prior.rows[0].role,
    },
    after: { deleted: true },
    req,
  });
  return res.json({ ok: true });
});

router.get("/audit", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const limit = adminLimit(req.query.limit);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const params: unknown[] = [];
  const keyset = appendKeysetDesc("e.created_at", "e.id", cursorKey, params);
  const scoped = scopeSql(actor, "u.district", params);
  params.push(limit + 1);
  const rows = await query(
    `SELECT e.*, u.name AS actor_name
     FROM audit_events e
     LEFT JOIN users u ON u.id = e.actor_id
     WHERE TRUE${keyset}${scoped}
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => ({
    id: String(r.id),
    action: String(r.action),
    entityType: String(r.entity_type),
    entityId: r.entity_id ? String(r.entity_id) : "",
    actorName: r.actor_name ? String(r.actor_name) : "",
    createdAt: new Date(String(r.created_at)).toISOString(),
  }));
  const page = pageResult(mapped, limit, (row) => row.createdAt);
  res.json({
    events: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

router.get("/events", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const limit = adminLimit(req.query.limit);
  const cursor = decodeOpaqueCursor(req.query.cursor);
  const params: unknown[] = [];
  let cursorSql = "";
  if (
    cursor &&
    typeof cursor.c === "number" &&
    typeof cursor.t === "string" &&
    typeof cursor.i === "string"
  ) {
    params.push(cursor.c, cursor.t, cursor.i);
    cursorSql = ` AND (
      COALESCE(rep.report_count, 0) < $1
      OR (COALESCE(rep.report_count, 0) = $1 AND e.starts_at > $2::timestamptz)
      OR (COALESCE(rep.report_count, 0) = $1 AND e.starts_at = $2::timestamptz AND e.id > $3)
    )`;
  }
  const scoped = scopeSql(actor, "e.district", params);
  params.push(limit + 1);
  const rows = await query(
    `SELECT e.*, u.name AS organizer_name,
            COALESCE(rep.report_count, 0)::int AS report_count,
            COALESCE(going.going_count, 0)::int AS going_count
     FROM events e
     LEFT JOIN users u ON u.id = e.organizer_id
     LEFT JOIN (
       SELECT event_id, COUNT(*)::int AS report_count
       FROM event_reports
       GROUP BY event_id
     ) rep ON rep.event_id = e.id
     LEFT JOIN (
       SELECT event_id, COUNT(*)::int AS going_count
       FROM event_rsvps
       WHERE status = 'going'
       GROUP BY event_id
     ) going ON going.event_id = e.id
     WHERE TRUE${cursorSql}${scoped}
     ORDER BY COALESCE(rep.report_count, 0) DESC, e.starts_at ASC, e.id ASC
     LIMIT $${params.length}`,
    params,
  );
  const mapped = rows.rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    description: String(r.description),
    venue: String(r.venue),
    startsAt: new Date(String(r.starts_at)).toISOString(),
    hidden: Boolean(r.hidden),
    reportCount: Number(r.report_count || 0),
    goingCount: Number(r.going_count || 0),
    organizerName: r.organizer_name ? String(r.organizer_name) : "",
    location: {
      district: String(r.district),
      mandal: String(r.mandal || ""),
      village: String(r.village || ""),
    },
  }));
  const page = pageOpaqueResult(mapped, limit, (row) => ({
    c: row.reportCount,
    t: row.startsAt,
    i: row.id,
  }));
  res.json({
    events: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

router.patch("/events/:id/hidden", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const hidden = Boolean(req.body?.hidden);
  const id = String(req.params.id);
  const prior = await query(`SELECT id, title, hidden, district FROM events WHERE id = $1`, [id]);
  if (!prior.rowCount) return res.status(404).json({ error: "Event not found" });
  if (denyOutOfScope(actor, prior.rows[0].district, res)) return;
  await query(`UPDATE events SET hidden = $2 WHERE id = $1`, [id, hidden]);
  await syncServiceFeedItem("event", id, {
    created: !hidden,
    district: String(prior.rows[0].district || ""),
  });
  await writeAuditEvent({
    actorId: actor.id,
    action: hidden ? "event.hide" : "event.unhide",
    entityType: "event",
    entityId: id,
    before: { hidden: Boolean(prior.rows[0].hidden), title: prior.rows[0].title },
    after: { hidden },
    req,
  });
  return res.json({ ok: true, id, hidden });
});

router.delete("/events/:id", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const id = String(req.params.id);
  const prior = await query(`SELECT id, title, district FROM events WHERE id = $1`, [id]);
  if (!prior.rowCount) return res.status(404).json({ error: "Event not found" });
  if (denyOutOfScope(actor, prior.rows[0].district, res)) return;
  await query(`DELETE FROM events WHERE id = $1`, [id]);
  await syncServiceFeedItem("event", id, { district: String(prior.rows[0].district || "") });
  await writeAuditEvent({
    actorId: actor.id,
    action: "event.delete",
    entityType: "event",
    entityId: id,
    before: { title: prior.rows[0].title },
    req,
  });
  return res.json({ ok: true, id });
});

export default router;
