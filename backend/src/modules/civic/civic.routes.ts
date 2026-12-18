import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { mapCivic } from "../../shared/database/mappers.js";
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
import { appendSampleVisibility } from "../../shared/sampleData/sampleVisibility.js";

const router = Router();
router.use(publicReadRateLimit);

router.get("/", optionalAuth, requireDistrictQuery, async (req: AuthRequest, res) => {
  const { district, status, cursor, limit: limitRaw } = req.query;
  const limit = parseLimit(limitRaw, 40, 100);
  const cursorKey = decodeKeysetCursor(cursor);
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (typeof district === "string" && district.trim()) {
    params.push(district.trim());
    clauses.push(`LOWER(district) = LOWER($${params.length})`);
  }
  if (typeof status === "string" && status) {
    params.push(status);
    clauses.push(`status = $${params.length}`);
  }
  appendSampleVisibility(clauses, params, "user_id", req.userId);

  const keyset = appendKeysetDesc("created_at", "id", cursorKey, params);
  const where = clauses.length
    ? `WHERE ${clauses.join(" AND ")}${keyset}`
    : keyset
      ? `WHERE TRUE${keyset}`
      : "";
  params.push(limit + 1);
  const rows = await query(
    `SELECT * FROM civic_reports ${where} ORDER BY created_at DESC, id DESC LIMIT $${params.length}`,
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

const createSchema = z.object({
  category: z.enum(["roads", "water", "electricity", "sanitation", "safety", "other"]),
  title: z.string().min(3),
  description: z.string().min(5),
  mediaUrl: z.string().min(1).optional().or(z.literal("")),
  mediaUrls: z.array(z.string().min(1)).max(6).optional(),
});

function normalizeMediaUrls(data: {
  mediaUrl?: string;
  mediaUrls?: string[];
}): string[] {
  const fromList = (data.mediaUrls || []).map((u) => u.trim()).filter(Boolean);
  if (fromList.length) return fromList.slice(0, 6);
  const single = data.mediaUrl?.trim();
  return single ? [single] : [];
}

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

  const row = await query(`SELECT * FROM civic_reports WHERE id = $1`, [id]);
  res.status(201).json({ report: mapCivic(row.rows[0]) });
});

const STATUS_VALUES = ["open", "in_progress", "resolved", "closed"] as const;
const MANAGER_ROLES = new Set(["super_admin", "admin"]);

const statusSchema = z.object({
  status: z.enum(STATUS_VALUES),
});

router.patch("/:id/status", requireAuth, async (req: AuthRequest, res) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid status" });

  const actor = await query(`SELECT role FROM users WHERE id = $1`, [req.userId]);
  if (!actor.rowCount || !MANAGER_ROLES.has(String(actor.rows[0].role))) {
    return res.status(403).json({ error: "Admin access required" });
  }

  const id = String(req.params.id);
  const result = await query(
    `UPDATE civic_reports SET status = $2 WHERE id = $1 RETURNING *`,
    [id, parsed.data.status],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Report not found" });
  return res.json({ report: mapCivic(result.rows[0]) });
});

export default router;
