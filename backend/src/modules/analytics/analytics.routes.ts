import { Router } from "express";
import { z } from "zod";
import { insertAnalyticsEvents } from "../../shared/analytics/track.js";
import { query } from "../../shared/database/postgres.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { analyticsIngestRateLimit } from "../../shared/middleware/rateLimit.js";

const router = Router();

export const CLIENT_EVENTS = [
  "page_view",
  "app_open",
  "guest_place_set",
  "data_saver_set",
  "read_aloud",
  "dictation_start",
  "voice_post",
  "ad_create",
  "signin_prompt",
  "signup_started",
  "share_click",
  "push_permission",
  "push_opened",
  "app_link_opened",
] as const;

const idPattern = /^[A-Za-z0-9_-]{8,64}$/;
const propValue = z.union([z.string().max(200), z.number().finite(), z.boolean(), z.null()]);

const batchSchema = z.object({
  anonId: z.string().regex(idPattern),
  sessionId: z.string().regex(idPattern).optional(),
  platform: z.enum(["web", "pwa", "android"]).default("web"),
  events: z
    .array(
      z.object({
        name: z.enum(CLIENT_EVENTS),
        path: z.string().max(300).optional(),
        props: z
          .record(propValue)
          .refine((p) => Object.keys(p).length <= 12, "Too many properties")
          .optional(),
        at: z.string().datetime().optional(),
      }),
    )
    .min(1)
    .max(25),
});

const DAY_MS = 86_400_000;

/** Client clocks drift; keep stored times between one day ago and now. */
function clampEventTime(raw: string | undefined, now: number) {
  const at = raw ? Date.parse(raw) : NaN;
  if (!Number.isFinite(at)) return new Date(now);
  return new Date(Math.min(now, Math.max(now - DAY_MS, at)));
}

router.post("/events", analyticsIngestRateLimit, optionalAuth, async (req: AuthRequest, res) => {
  const parsed = batchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid analytics batch" });
  }
  const { anonId, sessionId, platform, events } = parsed.data;

  let district: string | null = null;
  if (req.userId) {
    const row = await query<{ district: string | null }>(
      `SELECT district FROM users WHERE id = $1`,
      [req.userId],
    );
    district = row.rows[0]?.district || null;
  }

  const now = Date.now();
  await insertAnalyticsEvents(
    events.map((event) => ({
      name: event.name,
      userId: req.userId || null,
      anonId,
      sessionId: sessionId || null,
      platform,
      // Query strings can carry search text or share ids; keep only the route.
      path: event.path ? event.path.split(/[?#]/)[0] : null,
      district:
        district ||
        (typeof event.props?.district === "string" ? event.props.district.slice(0, 120) : null),
      props: event.props || {},
      at: clampEventTime(event.at, now),
    })),
  );
  res.status(202).json({ ok: true });
});

const IST = "Asia/Kolkata";
const ACTOR = `COALESCE(user_id, 'anon:' || anon_id)`;

router.get("/summary", requireAuth, async (req: AuthRequest, res) => {
  const role = await query<{ role: string }>(`SELECT role FROM users WHERE id = $1`, [req.userId]);
  if (role.rows[0]?.role !== "super_admin") {
    return res.status(403).json({ error: "Super admin access required" });
  }
  const days = Math.min(90, Math.max(1, Math.floor(Number(req.query.days) || 30)));

  const [active, daily, funnel, retention, platforms, topEvents, districts] = await Promise.all([
    query(
      `SELECT
         COUNT(DISTINCT ${ACTOR}) FILTER (WHERE created_at >= NOW() - INTERVAL '1 day')::int AS dau,
         COUNT(DISTINCT ${ACTOR}) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS wau,
         COUNT(DISTINCT ${ACTOR})::int AS mau,
         COUNT(DISTINCT user_id) FILTER (WHERE created_at >= NOW() - INTERVAL '1 day')::int AS dau_members,
         COUNT(DISTINCT user_id) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS wau_members,
         COUNT(DISTINCT user_id)::int AS mau_members
       FROM analytics_events
       WHERE platform <> 'server' AND created_at >= NOW() - INTERVAL '30 days'`,
    ),
    query(
      `WITH days AS (
         SELECT gs::date AS day,
                (gs::date)::timestamp AT TIME ZONE '${IST}' AS starts,
                ((gs::date) + 1)::timestamp AT TIME ZONE '${IST}' AS ends
         FROM generate_series(
           ((NOW() AT TIME ZONE '${IST}')::date - ($1::int - 1))::timestamp,
           (NOW() AT TIME ZONE '${IST}')::date::timestamp,
           INTERVAL '1 day'
         ) AS gs
       )
       SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
         (SELECT COUNT(DISTINCT ${ACTOR}) FROM analytics_events e
           WHERE e.platform <> 'server' AND e.created_at >= d.starts AND e.created_at < d.ends)::int AS visitors,
         (SELECT COUNT(DISTINCT e.user_id) FROM analytics_events e
           WHERE e.platform <> 'server' AND e.created_at >= d.starts AND e.created_at < d.ends)::int AS members,
         (SELECT COUNT(*) FROM users u
           WHERE u.created_at >= d.starts AND u.created_at < d.ends AND u.role <> 'super_admin')::int AS signups,
         (SELECT COUNT(*) FROM posts p
           WHERE p.created_at >= d.starts AND p.created_at < d.ends)::int AS posts
       FROM days d
       ORDER BY d.day`,
      [days],
    ),
    query(
      `WITH ev AS (
         SELECT * FROM analytics_events WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day')
       )
       SELECT
         (SELECT COUNT(DISTINCT anon_id) FROM ev
           WHERE name = 'page_view' AND path = '/')::int AS landing,
         (SELECT COUNT(DISTINCT anon_id) FROM ev
           WHERE name = 'page_view' AND user_id IS NULL AND path LIKE '/app%')::int AS guest_browse,
         (SELECT COUNT(DISTINCT anon_id) FROM ev WHERE name = 'signup_started')::int AS signup_started,
         (SELECT COUNT(*) FROM users
           WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day') AND role <> 'super_admin')::int AS registered,
         (SELECT COUNT(*) FROM users
           WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day') AND role <> 'super_admin'
             AND COALESCE(account_status, 'approved') = 'approved')::int AS approved,
         (SELECT COUNT(*) FROM users WHERE account_status = 'pending')::int AS pending_now,
         (SELECT ROUND(AVG((props->>'waitMinutes')::numeric))::int FROM ev
           WHERE name = 'account_approved' AND props ? 'waitMinutes') AS avg_approval_minutes`,
      [days],
    ),
    query(
      `WITH cohort AS (
         SELECT id, created_at FROM users
         WHERE created_at >= NOW() - INTERVAL '120 days'
           AND role NOT IN ('admin', 'super_admin')
           AND COALESCE(account_status, 'approved') = 'approved'
       )
       SELECT
         COUNT(*) FILTER (WHERE c.created_at <= NOW() - INTERVAL '1 day')::int AS d1_eligible,
         COUNT(*) FILTER (WHERE c.created_at <= NOW() - INTERVAL '1 day' AND EXISTS (
           SELECT 1 FROM analytics_events e WHERE e.user_id = c.id AND e.platform <> 'server'
             AND e.created_at >= c.created_at + INTERVAL '1 day'))::int AS d1_returned,
         COUNT(*) FILTER (WHERE c.created_at <= NOW() - INTERVAL '7 days')::int AS d7_eligible,
         COUNT(*) FILTER (WHERE c.created_at <= NOW() - INTERVAL '7 days' AND EXISTS (
           SELECT 1 FROM analytics_events e WHERE e.user_id = c.id AND e.platform <> 'server'
             AND e.created_at >= c.created_at + INTERVAL '7 days'))::int AS d7_returned,
         COUNT(*) FILTER (WHERE c.created_at <= NOW() - INTERVAL '30 days')::int AS d30_eligible,
         COUNT(*) FILTER (WHERE c.created_at <= NOW() - INTERVAL '30 days' AND EXISTS (
           SELECT 1 FROM analytics_events e WHERE e.user_id = c.id AND e.platform <> 'server'
             AND e.created_at >= c.created_at + INTERVAL '30 days'))::int AS d30_returned
       FROM cohort c`,
    ),
    query(
      `SELECT platform, COUNT(DISTINCT ${ACTOR})::int AS visitors
       FROM analytics_events
       WHERE platform <> 'server' AND created_at >= NOW() - ($1::int * INTERVAL '1 day')
       GROUP BY platform ORDER BY visitors DESC`,
      [days],
    ),
    query(
      `SELECT name, COUNT(*)::int AS count
       FROM analytics_events
       WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day')
       GROUP BY name ORDER BY count DESC LIMIT 15`,
      [days],
    ),
    query(
      `SELECT district, COUNT(DISTINCT ${ACTOR})::int AS visitors
       FROM analytics_events
       WHERE platform <> 'server' AND district IS NOT NULL AND btrim(district) <> ''
         AND created_at >= NOW() - ($1::int * INTERVAL '1 day')
       GROUP BY district ORDER BY visitors DESC LIMIT 10`,
      [days],
    ),
  ]);

  const a = active.rows[0] || {};
  const f = funnel.rows[0] || {};
  const r = retention.rows[0] || {};
  const rate = (returned: number, eligible: number) =>
    eligible > 0 ? Math.round((returned / eligible) * 1000) / 10 : null;

  res.json({
    days,
    active: {
      dau: a.dau ?? 0,
      wau: a.wau ?? 0,
      mau: a.mau ?? 0,
      dauMembers: a.dau_members ?? 0,
      wauMembers: a.wau_members ?? 0,
      mauMembers: a.mau_members ?? 0,
    },
    daily: daily.rows,
    funnel: {
      landing: f.landing ?? 0,
      guestBrowse: f.guest_browse ?? 0,
      signupStarted: f.signup_started ?? 0,
      registered: f.registered ?? 0,
      approved: f.approved ?? 0,
      pendingNow: f.pending_now ?? 0,
      avgApprovalMinutes: f.avg_approval_minutes ?? null,
    },
    retention: {
      d1: {
        eligible: r.d1_eligible ?? 0,
        returned: r.d1_returned ?? 0,
        rate: rate(r.d1_returned ?? 0, r.d1_eligible ?? 0),
      },
      d7: {
        eligible: r.d7_eligible ?? 0,
        returned: r.d7_returned ?? 0,
        rate: rate(r.d7_returned ?? 0, r.d7_eligible ?? 0),
      },
      d30: {
        eligible: r.d30_eligible ?? 0,
        returned: r.d30_returned ?? 0,
        rate: rate(r.d30_returned ?? 0, r.d30_eligible ?? 0),
      },
    },
    platforms: platforms.rows,
    topEvents: topEvents.rows,
    districts: districts.rows,
  });
});

export default router;
