import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { mapEvent } from "../../shared/database/mappers.js";
import type { EventItem } from "../../shared/types/models.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import { canonicalizeUploadRef } from "../../shared/security/uploadPath.js";
import {
  appendKeysetAsc,
  decodeKeysetCursor,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";
import { writeAuditEvent } from "../../shared/audit/writeAuditEvent.js";
import { isManagerRole } from "../admin/admin.moderation.service.js";
import { inAdminScope } from "../../shared/auth/adminScope.js";
import { syncServiceFeedItem } from "../feed/serviceFeedItems.js";

const router = Router();
router.use(publicReadRateLimit);

async function attachRsvp(events: EventItem[], viewerId?: string) {
  if (!events.length) return events;
  const ids = events.map((event) => event.id);
  const counts = await query(
    `SELECT event_id,
            COUNT(*) FILTER (WHERE status = 'going')::int AS going_count,
            COUNT(*) FILTER (WHERE status = 'maybe')::int AS maybe_count
     FROM event_rsvps
     WHERE event_id = ANY($1::text[])
     GROUP BY event_id`,
    [ids],
  );
  const mine = viewerId
    ? await query(
        `SELECT event_id, status FROM event_rsvps
         WHERE user_id = $1 AND event_id = ANY($2::text[])`,
        [viewerId, ids],
      )
    : { rows: [] as Array<{ event_id: string; status: string }> };
  const countMap = new Map(
    counts.rows.map((row) => [
      String(row.event_id),
      { going: Number(row.going_count || 0), maybe: Number(row.maybe_count || 0) },
    ]),
  );
  const mineMap = new Map(
    mine.rows.map((row) => [String(row.event_id), String(row.status)]),
  );
  return events.map((event) => {
    const count = countMap.get(event.id);
    const my = mineMap.get(event.id);
    return {
      ...event,
      goingCount: count?.going || 0,
      maybeCount: count?.maybe || 0,
      myRsvp: my === "going" || my === "maybe" ? my : null,
    };
  });
}

async function loadEventActor(userId: string | undefined) {
  if (!userId) return null;
  const actor = await query(`SELECT id, role, district FROM users WHERE id = $1`, [userId]);
  if (!actor.rowCount) return null;
  return {
    id: String(actor.rows[0].id),
    role: String(actor.rows[0].role || ""),
    district: String(actor.rows[0].district || ""),
  };
}

function canMutateEvent(
  actor: { id: string; role: string; district: string },
  event: Record<string, unknown>,
) {
  if (String(event.organizer_id || "") === actor.id) return true;
  return isManagerRole(actor.role) && inAdminScope(actor, event.district);
}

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
  clauses.push(`COALESCE(hidden, false) = false`);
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
    events: await attachRsvp(page.items, req.userId),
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
  const fromList = (data.mediaUrls || [])
    .map((u) => canonicalizeUploadRef(u.trim()))
    .filter(Boolean);
  if (fromList.length) return fromList.slice(0, 6);
  const single = data.mediaUrl?.trim();
  return single ? [canonicalizeUploadRef(single)] : [];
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
  const [event] = await attachRsvp([mapEvent(row.rows[0])], req.userId);
  await syncServiceFeedItem("event", id, { created: true });
  res.status(201).json({ event });
});

const updateSchema = createSchema;

router.patch("/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id || "").trim();
  if (!id) return res.status(400).json({ error: "Event id required" });
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const existing = await query(`SELECT * FROM events WHERE id = $1`, [id]);
  if (!existing.rowCount) return res.status(404).json({ error: "Event not found" });
  const actor = await loadEventActor(req.userId);
  if (!actor) return res.status(401).json({ error: "Unauthorized" });
  if (!canMutateEvent(actor, existing.rows[0])) {
    return res.status(403).json({ error: "You can only edit your own events" });
  }

  const incomingMedia = normalizeMediaUrls(parsed.data);
  const keepMedia = incomingMedia.length === 0 && parsed.data.mediaUrls === undefined && !parsed.data.mediaUrl;
  let mediaUrls = incomingMedia;
  let mediaUrl = incomingMedia[0] || null;
  if (keepMedia) {
    const mapped = mapEvent(existing.rows[0]);
    mediaUrls = mapped.mediaUrls || [];
    mediaUrl = mapped.mediaUrl || null;
  }

  await query(
    `UPDATE events
     SET title = $2, description = $3, venue = $4, starts_at = $5, ends_at = $6,
         media_url = $7, media_urls = $8::jsonb
     WHERE id = $1`,
    [
      id,
      parsed.data.title.trim(),
      parsed.data.description.trim(),
      parsed.data.venue.trim(),
      parsed.data.startsAt,
      parsed.data.endsAt || null,
      mediaUrl,
      JSON.stringify(mediaUrls),
    ],
  );
  const row = await query(`SELECT * FROM events WHERE id = $1`, [id]);
  const [event] = await attachRsvp([mapEvent(row.rows[0])], req.userId);
  await syncServiceFeedItem("event", id);
  res.json({ event });
});

router.delete("/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id || "").trim();
  const existing = await query(`SELECT * FROM events WHERE id = $1`, [id]);
  if (!existing.rowCount) return res.status(404).json({ error: "Event not found" });
  const actor = await loadEventActor(req.userId);
  if (!actor) return res.status(401).json({ error: "Unauthorized" });
  if (!canMutateEvent(actor, existing.rows[0])) {
    return res.status(403).json({ error: "You can only delete your own events" });
  }
  await query(`DELETE FROM events WHERE id = $1`, [id]);
  await syncServiceFeedItem("event", id, { district: String(existing.rows[0].district || "") });
  await writeAuditEvent({
    actorId: actor.id,
    action: "event.delete",
    entityType: "event",
    entityId: id,
    before: { title: existing.rows[0].title },
    req,
  });
  res.json({ ok: true, id });
});

const rsvpSchema = z.object({
  status: z.enum(["going", "maybe", "none"]),
});

router.post("/:id/rsvp", requireAuth, async (req: AuthRequest, res) => {
  const parsed = rsvpSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose going, maybe, or none" });
  const id = String(req.params.id || "").trim();
  const existing = await query(
    `SELECT id, COALESCE(hidden, false) AS hidden FROM events WHERE id = $1`,
    [id],
  );
  if (!existing.rowCount || Boolean(existing.rows[0].hidden)) {
    return res.status(404).json({ error: "Event not found" });
  }
  if (parsed.data.status === "none") {
    await query(`DELETE FROM event_rsvps WHERE event_id = $1 AND user_id = $2`, [id, req.userId]);
  } else {
    await query(
      `INSERT INTO event_rsvps (event_id, user_id, status, updated_at)
       VALUES ($1,$2,$3,NOW())
       ON CONFLICT (event_id, user_id)
       DO UPDATE SET status = EXCLUDED.status, updated_at = NOW()`,
      [id, req.userId, parsed.data.status],
    );
  }
  const row = await query(`SELECT * FROM events WHERE id = $1`, [id]);
  const [event] = await attachRsvp([mapEvent(row.rows[0])], req.userId);
  res.json({ event });
});

const reportSchema = z.object({
  reason: z.string().min(3).max(400),
});

router.post("/:id/report", requireAuth, async (req: AuthRequest, res) => {
  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Add a short reason" });
  const id = String(req.params.id || "").trim();
  const existing = await query(
    `SELECT id, organizer_id, COALESCE(hidden, false) AS hidden FROM events WHERE id = $1`,
    [id],
  );
  if (!existing.rowCount || Boolean(existing.rows[0].hidden)) {
    return res.status(404).json({ error: "Event not found" });
  }
  if (String(existing.rows[0].organizer_id || "") === String(req.userId)) {
    return res.status(400).json({ error: "You cannot report your own event" });
  }
  try {
    await query(
      `INSERT INTO event_reports (id, event_id, user_id, reason)
       VALUES ($1,$2,$3,$4)`,
      [nanoid(), id, req.userId, parsed.data.reason.trim()],
    );
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "23505") {
      return res.status(409).json({ error: "You already reported this event" });
    }
    throw err;
  }
  res.status(201).json({ ok: true });
});

export default router;
