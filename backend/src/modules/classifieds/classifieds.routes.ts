import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { inAdminScope } from "../../shared/auth/adminScope.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import { canonicalizeUploadRef } from "../../shared/security/uploadPath.js";
import { writeAuditEvent } from "../../shared/audit/writeAuditEvent.js";
import {
  appendKeysetDesc,
  decodeKeysetCursor,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";
import { toIsoTimestamp } from "../../shared/time/isoTimestamp.js";
import { syncServiceFeedItem } from "../feed/serviceFeedItems.js";
import { screenText } from "../moderation/moderation.service.js";

const router = Router();
router.use(publicReadRateLimit);

const AUTO_APPROVE_ROLES = new Set(["admin", "super_admin"]);
const MANAGER_ROLES = new Set(["admin", "super_admin"]);

const CATEGORIES = [
  "general",
  "goods",
  "vehicles",
  "property",
  "services",
  "agriculture",
  "tuition",
  "other",
] as const;

function mapClassified(row: Record<string, unknown>) {
  let mediaUrls: string[] = [];
  try {
    const raw = row.media_urls;
    if (Array.isArray(raw)) mediaUrls = raw.map(String);
    else if (typeof raw === "string") mediaUrls = JSON.parse(raw);
  } catch {
    mediaUrls = [];
  }
  return {
    id: String(row.id),
    title: String(row.title),
    price: row.price ? String(row.price) : undefined,
    category: String(row.category || "general"),
    description: String(row.description),
    mediaUrl: row.media_url ? String(row.media_url) : mediaUrls[0],
    mediaUrls,
    status: String(row.status || "approved"),
    location: {
      state: String(row.state),
      district: String(row.district),
      mandal: String(row.mandal || ""),
      village: String(row.village || ""),
    },
    postedBy: row.posted_by ? String(row.posted_by) : null,
    posterName: row.poster_name ? String(row.poster_name) : null,
    posterPhone: row.poster_phone ? String(row.poster_phone) : null,
    createdAt: toIsoTimestamp(row.created_at),
  };
}

router.get("/", optionalAuth, requireDistrictQuery, async (req: AuthRequest, res) => {
  const district = String(req.query.district || "").trim();
  const q = String(req.query.q || "").trim();
  const category = String(req.query.category || "").trim();
  const limit = parseLimit(req.query.limit, 40, 100);
  const cursorKey = decodeKeysetCursor(req.query.cursor);
  const clauses: string[] = [`c.status = 'approved'`];
  const params: unknown[] = [];

  if (district) {
    params.push(district);
    clauses.push(`LOWER(c.district) = LOWER($${params.length})`);
  }
  if (category) {
    params.push(category);
    clauses.push(`LOWER(c.category) = LOWER($${params.length})`);
  }
  if (q) {
    params.push(`%${q}%`);
    clauses.push(
      `(c.title ILIKE $${params.length} OR c.description ILIKE $${params.length})`,
    );
  }

  const keyset = appendKeysetDesc("c.created_at", "c.id", cursorKey, params);
  const where = `WHERE ${clauses.join(" AND ")}${keyset}`;
  params.push(limit + 1);
  // Never expose poster phone on the public list (contact via in-app chat)
  const rows = await query(
    `SELECT c.*, u.name AS poster_name, NULL AS poster_phone
     FROM classifieds c
     LEFT JOIN users u ON u.id = c.posted_by
     ${where}
     ORDER BY c.created_at DESC, c.id DESC
     LIMIT $${params.length}`,
    params,
  );
  const page = pageResult(
    rows.rows.map((r) => mapClassified(r)),
    limit,
    (c) => c.createdAt,
  );
  res.json({
    classifieds: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

/** Admin of the listing's district, or a super admin. */
async function managesListing(userId: string | null | undefined, listingDistrict: unknown) {
  if (!userId) return false;
  const actor = await query(`SELECT role, district FROM users WHERE id = $1`, [userId]);
  if (!actor.rowCount) return false;
  const role = String(actor.rows[0].role || "");
  return (
    MANAGER_ROLES.has(role) &&
    inAdminScope({ role, district: actor.rows[0].district }, listingDistrict)
  );
}

router.get("/mine", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(
    `SELECT c.*, u.name AS poster_name, NULL AS poster_phone
     FROM classifieds c
     LEFT JOIN users u ON u.id = c.posted_by
     WHERE c.posted_by = $1
     ORDER BY c.created_at DESC, c.id DESC
     LIMIT 100`,
    [req.userId],
  );
  res.json({ classifieds: rows.rows.map((r) => mapClassified(r)) });
});

router.get("/:id", optionalAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id || "").trim();
  if (!id) return res.status(400).json({ error: "Listing id required" });

  const rows = await query(
    `SELECT c.*, u.name AS poster_name, NULL AS poster_phone
     FROM classifieds c
     LEFT JOIN users u ON u.id = c.posted_by
     WHERE c.id = $1`,
    [id],
  );
  if (!rows.rowCount) return res.status(404).json({ error: "Listing not found" });

  const row = rows.rows[0];
  const ownerId = String(row.posted_by || "");
  const isOwner = Boolean(req.userId && ownerId === String(req.userId));
  const status = String(row.status || "approved");
  if (status !== "approved" && !isOwner && !(await managesListing(req.userId, row.district))) {
    return res.status(404).json({ error: "Listing not found" });
  }

  res.json({ classified: mapClassified(row) });
});

const createSchema = z.object({
  title: z.string().min(3).max(120),
  price: z.string().max(40).optional(),
  category: z.enum(CATEGORIES).optional().default("general"),
  description: z.string().min(10).max(2000),
  mediaUrl: z.string().optional().or(z.literal("")),
  mediaUrls: z.array(z.string().min(1)).max(6).optional(),
});

router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  if (!userRes.rowCount) return res.status(404).json({ error: "User not found" });
  const user = userRes.rows[0];

  const screen = screenText(parsed.data.title, parsed.data.description);
  if (!screen.ok) return res.status(screen.status).json({ error: screen.error, code: screen.code });

  const mediaUrls = (parsed.data.mediaUrls || [])
    .map((u) => canonicalizeUploadRef(u.trim()))
    .filter(Boolean)
    .slice(0, 6);
  if (!mediaUrls.length && parsed.data.mediaUrl?.trim()) {
    mediaUrls.push(canonicalizeUploadRef(parsed.data.mediaUrl.trim()));
  }

  const id = nanoid();
  const autoApprove = AUTO_APPROVE_ROLES.has(String(user.role || "citizen"));
  const status = autoApprove ? "approved" : "pending";
  await query(
    `INSERT INTO classifieds
      (id, title, price, category, description, media_url, media_urls, status,
       state, district, mandal, village, posted_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13)`,
    [
      id,
      parsed.data.title.trim(),
      parsed.data.price?.trim() || null,
      parsed.data.category,
      parsed.data.description.trim(),
      mediaUrls[0] || null,
      JSON.stringify(mediaUrls),
      status,
      user.state,
      user.district,
      user.mandal,
      user.village,
      user.id,
    ],
  );

  const row = await query(
    `SELECT c.*, u.name AS poster_name, u.phone AS poster_phone
     FROM classifieds c
     LEFT JOIN users u ON u.id = c.posted_by
     WHERE c.id = $1`,
    [id],
  );
  if (status === "approved") {
    await syncServiceFeedItem("classified", id, { created: true });
  }
  res.status(201).json({ classified: mapClassified(row.rows[0]) });
});

const updateSchema = z.object({
  title: z.string().min(3).max(120),
  price: z.string().max(40).optional(),
  category: z.enum(CATEGORIES).optional().default("general"),
  description: z.string().min(10).max(2000),
  mediaUrl: z.string().optional().or(z.literal("")),
  mediaUrls: z.array(z.string().min(1)).max(6).optional(),
});

router.patch("/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id || "").trim();
  if (!id) return res.status(400).json({ error: "Listing id required" });

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const existing = await query(`SELECT * FROM classifieds WHERE id = $1`, [id]);
  if (!existing.rowCount) return res.status(404).json({ error: "Listing not found" });

  const row = existing.rows[0];
  const actor = await query(`SELECT id, role FROM users WHERE id = $1`, [req.userId]);
  if (!actor.rowCount) return res.status(401).json({ error: "Unauthorized" });

  const isOwner = String(row.posted_by || "") === String(req.userId);
  const isAdmin = await managesListing(req.userId, row.district);
  if (!isOwner && !isAdmin) {
    return res.status(403).json({ error: "You can only edit your own listings" });
  }

  const screen = screenText(parsed.data.title, parsed.data.description);
  if (!screen.ok) return res.status(screen.status).json({ error: screen.error, code: screen.code });

  const mediaUrls = (parsed.data.mediaUrls || [])
    .map((u) => canonicalizeUploadRef(u.trim()))
    .filter(Boolean)
    .slice(0, 6);
  if (!mediaUrls.length && parsed.data.mediaUrl?.trim()) {
    mediaUrls.push(canonicalizeUploadRef(parsed.data.mediaUrl.trim()));
  }

  const keepExistingMedia = mediaUrls.length === 0;
  let nextMediaUrls: string[] = mediaUrls;
  let nextMediaUrl: string | null = mediaUrls[0] || null;
  if (keepExistingMedia) {
    try {
      const raw = row.media_urls;
      if (Array.isArray(raw)) nextMediaUrls = raw.map(String);
      else if (typeof raw === "string") nextMediaUrls = JSON.parse(raw);
    } catch {
      nextMediaUrls = [];
    }
    nextMediaUrl = row.media_url ? String(row.media_url) : nextMediaUrls[0] || null;
  }

  const nextStatus =
    isAdmin || String(row.status) === "pending" ? String(row.status) : "pending";

  await query(
    `UPDATE classifieds
     SET title = $2,
         price = $3,
         category = $4,
         description = $5,
         media_url = $6,
         media_urls = $7::jsonb,
         status = $8
     WHERE id = $1`,
    [
      id,
      parsed.data.title.trim(),
      parsed.data.price?.trim() || null,
      parsed.data.category,
      parsed.data.description.trim(),
      nextMediaUrl,
      JSON.stringify(nextMediaUrls),
      nextStatus,
    ],
  );

  const updated = await query(
    `SELECT c.*, u.name AS poster_name, NULL AS poster_phone
     FROM classifieds c
     LEFT JOIN users u ON u.id = c.posted_by
     WHERE c.id = $1`,
    [id],
  );
  await syncServiceFeedItem("classified", id, { district: String(row.district || "") });
  res.json({ classified: mapClassified(updated.rows[0]) });
});

router.delete("/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id || "").trim();
  const existing = await query(`SELECT * FROM classifieds WHERE id = $1`, [id]);
  if (!existing.rowCount) return res.status(404).json({ error: "Listing not found" });
  const row = existing.rows[0];
  const isOwner = String(row.posted_by || "") === String(req.userId);
  if (!isOwner && !(await managesListing(req.userId, row.district))) {
    return res.status(403).json({ error: "You can only delete your own listings" });
  }
  await query(`DELETE FROM classifieds WHERE id = $1`, [id]);
  await syncServiceFeedItem("classified", id, { district: String(row.district || "") });
  await writeAuditEvent({
    actorId: req.userId,
    action: "classified.delete",
    entityType: "classified",
    entityId: id,
    before: { title: row.title, status: row.status },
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
  const existing = await query(`SELECT id, posted_by, status FROM classifieds WHERE id = $1`, [id]);
  if (!existing.rowCount) return res.status(404).json({ error: "Listing not found" });
  if (String(existing.rows[0].posted_by || "") === String(req.userId)) {
    return res.status(400).json({ error: "You cannot report your own listing" });
  }
  try {
    await query(
      `INSERT INTO classified_reports (id, listing_id, user_id, reason)
       VALUES ($1,$2,$3,$4)`,
      [nanoid(), id, req.userId, parsed.data.reason.trim()],
    );
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "23505") {
      return res.status(409).json({ error: "You already reported this listing" });
    }
    throw err;
  }
  res.status(201).json({ ok: true });
});

export default router;
