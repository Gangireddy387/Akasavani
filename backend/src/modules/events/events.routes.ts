import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { mapEvent } from "../../shared/database/mappers.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import {
  appendKeysetAsc,
  decodeKeysetCursor,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";
import { appendSampleVisibility } from "../../shared/sampleData/sampleVisibility.js";

const router = Router();
router.use(publicReadRateLimit);

router.get("/", optionalAuth, requireDistrictQuery, async (req: AuthRequest, res) => {
  const { district, cursor, limit: limitRaw } = req.query;
  const limit = parseLimit(limitRaw, 40, 100);
  const cursorKey = decodeKeysetCursor(cursor);
  const params: unknown[] = [];
  const clauses: string[] = [];
  if (typeof district === "string" && district.trim()) {
    params.push(district.trim());
    clauses.push(`LOWER(district) = LOWER($${params.length})`);
  }
  appendSampleVisibility(clauses, params, "organizer_id", req.userId);
  const keyset = appendKeysetAsc("starts_at", "id", cursorKey, params);
  const where = clauses.length
    ? `WHERE ${clauses.join(" AND ")}${keyset}`
    : keyset
      ? `WHERE TRUE${keyset}`
      : "";
  params.push(limit + 1);
  const rows = await query(
    `SELECT * FROM events ${where} ORDER BY starts_at ASC, id ASC LIMIT $${params.length}`,
    params,
  );
  const page = pageResult(
    rows.rows.map((r) => mapEvent(r)),
    limit,
    (e) => e.startsAt,
  );
  res.json({
    events: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

const createSchema = z.object({
  title: z.string().min(3),
  description: z.string().min(5),
  venue: z.string().min(2),
  startsAt: z.string(),
  endsAt: z.string().optional(),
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
    `INSERT INTO events
      (id, title, description, venue, starts_at, ends_at, media_url, media_urls, state, district, mandal, village, organizer_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13)`,
    [
      id,
      parsed.data.title,
      parsed.data.description,
      parsed.data.venue,
      parsed.data.startsAt,
      parsed.data.endsAt || null,
      mediaUrl,
      JSON.stringify(mediaUrls),
      user.state,
      user.district,
      user.mandal,
      user.village,
      user.id,
    ],
  );

  const row = await query(`SELECT * FROM events WHERE id = $1`, [id]);
  res.status(201).json({ event: mapEvent(row.rows[0]) });
});

export default router;
