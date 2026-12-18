import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import {
  feedCacheKey,
  getCachedFeed,
  invalidateFeedCache,
  setCachedFeed,
  toPublicFeedPosts,
} from "../../shared/cache/feedCache.js";
import { query } from "../../shared/database/postgres.js";
import {
  mapCivic,
  mapEvent,
  mapJob,
  mapLiveSession,
  mapPost,
  publicUserFromRow,
} from "../../shared/database/mappers.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import {
  emitLiveEnded,
  emitLiveJoinRequest,
  emitLiveJoinStatus,
  emitLiveStarted,
  emitPostCommented,
  emitPostCreated,
  emitPostDeleted,
  emitPostLiked,
  emitPostReported,
  emitPostUpdated,
} from "../../shared/realtime/socket.js";
import type { LiveJoinRequest } from "../../shared/types/models.js";

const router = Router();

const actionLocationSchema = z
  .object({
    lat: z.number().optional(),
    lng: z.number().optional(),
    label: z.string().optional(),
  })
  .optional();

type LikeRow = {
  post_id: string;
  user_id: string;
  location_label: string | null;
  lat: number | null;
  lng: number | null;
  created_at: string;
  name: string;
};

type CommentRow = {
  post_id: string;
  id: string;
  author_id: string;
  body: string;
  created_at: string;
  author_name: string | null;
};

/** Opaque keyset cursor: created_at + id (DESC). */
function encodeFeedCursor(createdAt: string | Date, id: string): string {
  const t =
    createdAt instanceof Date
      ? createdAt.toISOString()
      : new Date(String(createdAt)).toISOString();
  return Buffer.from(JSON.stringify({ t, i: id }), "utf8").toString("base64url");
}

function decodeFeedCursor(raw: unknown): { t: string; i: string } | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as {
      t?: unknown;
      i?: unknown;
    };
    if (typeof parsed.t !== "string" || typeof parsed.i !== "string") return null;
    if (Number.isNaN(Date.parse(parsed.t))) return null;
    return { t: parsed.t, i: parsed.i };
  } catch {
    return null;
  }
}

function parseFeedLimit(raw: unknown, fallback = 20): number {
  const n = typeof raw === "string" ? Number(raw) : typeof raw === "number" ? raw : fallback;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(50, Math.max(1, Math.floor(n)));
}

type EnrichMode = "list" | "detail";

/**
 * Batch enrich posts — fixed query count regardless of page size (no N+1).
 * `list` = counts + light meta (feed pages). `detail` = full likes/comments arrays.
 */
async function enrichPostsBatch(
  postIds: string[],
  viewerId?: string,
  mode: EnrichMode = "list",
) {
  if (!postIds.length) return [] as Record<string, unknown>[];

  const postsRes = await query(`SELECT * FROM posts WHERE id = ANY($1::text[])`, [postIds]);
  const byId = new Map(postsRes.rows.map((r) => [String(r.id), r]));
  const ordered = postIds.map((id) => byId.get(id)).filter(Boolean) as Record<
    string,
    unknown
  >[];
  if (!ordered.length) return [];

  const authorIds = Array.from(
    new Set(ordered.map((r) => String(r.author_id)).filter(Boolean)),
  );
  const authorsRes = authorIds.length
    ? await query(`SELECT * FROM users WHERE id = ANY($1::text[])`, [authorIds])
    : { rows: [] as Record<string, unknown>[] };
  const authors = new Map(
    authorsRes.rows.map((u) => [String(u.id), publicUserFromRow(u)]),
  );

  const likeCountByPost = new Map<string, number>();
  const likesByPost = new Map<string, LikeRow[]>();
  const recentByPost = new Map<string, LikeRow[]>();

  if (mode === "detail") {
    const likesRes = await query<LikeRow>(
      `SELECT pl.post_id, pl.user_id, pl.location_label, pl.lat, pl.lng, pl.created_at, u.name
       FROM post_likes pl
       JOIN users u ON u.id = pl.user_id
       WHERE pl.post_id = ANY($1::text[])
       ORDER BY pl.created_at DESC NULLS LAST`,
      [postIds],
    );
    for (const row of likesRes.rows) {
      const pid = String(row.post_id);
      const list = likesByPost.get(pid) || [];
      list.push(row);
      likesByPost.set(pid, list);
    }
    for (const [pid, list] of likesByPost) {
      likeCountByPost.set(pid, list.length);
      recentByPost.set(
        pid,
        list.filter((l) => l.location_label).slice(0, 3),
      );
    }
  } else {
    const counts = await query<{ post_id: string; c: number }>(
      `SELECT post_id, COUNT(*)::int AS c
       FROM post_likes
       WHERE post_id = ANY($1::text[])
       GROUP BY post_id`,
      [postIds],
    );
    for (const row of counts.rows) {
      likeCountByPost.set(String(row.post_id), Number(row.c || 0));
    }
    const recent = await query<LikeRow>(
      `SELECT post_id, user_id, location_label, lat, lng, created_at, name FROM (
         SELECT pl.post_id, pl.user_id, pl.location_label, pl.lat, pl.lng, pl.created_at, u.name,
                ROW_NUMBER() OVER (
                  PARTITION BY pl.post_id
                  ORDER BY pl.created_at DESC NULLS LAST
                ) AS rn
         FROM post_likes pl
         JOIN users u ON u.id = pl.user_id
         WHERE pl.post_id = ANY($1::text[])
           AND pl.location_label IS NOT NULL
           AND BTRIM(pl.location_label) <> ''
       ) x
       WHERE rn <= 3`,
      [postIds],
    );
    for (const row of recent.rows) {
      const pid = String(row.post_id);
      const list = recentByPost.get(pid) || [];
      list.push(row);
      recentByPost.set(pid, list);
    }
  }

  const commentCountByPost = new Map<string, number>();
  const commentsByPost = new Map<string, CommentRow[]>();

  if (mode === "detail") {
    const commentsRes = await query<CommentRow>(
      `SELECT c.post_id, c.id, c.author_id, c.body, c.created_at, u.name AS author_name
       FROM post_comments c
       LEFT JOIN users u ON u.id = c.author_id
       WHERE c.post_id = ANY($1::text[])
       ORDER BY c.created_at ASC`,
      [postIds],
    );
    for (const row of commentsRes.rows) {
      const pid = String(row.post_id);
      const list = commentsByPost.get(pid) || [];
      list.push(row);
      commentsByPost.set(pid, list);
    }
    for (const [pid, list] of commentsByPost) {
      commentCountByPost.set(pid, list.length);
    }
  } else {
    const counts = await query<{ post_id: string; c: number }>(
      `SELECT post_id, COUNT(*)::int AS c
       FROM post_comments
       WHERE post_id = ANY($1::text[])
       GROUP BY post_id`,
      [postIds],
    );
    for (const row of counts.rows) {
      commentCountByPost.set(String(row.post_id), Number(row.c || 0));
    }
  }

  const reportsByPost = new Map<
    string,
    {
      label: string;
      lat?: number | null;
      lng?: number | null;
      createdAt?: string;
    }
  >();
  const myLikeByPost = new Map<string, LikeRow>();
  if (viewerId) {
    const reports = await query(
      `SELECT post_id, location_label, lat, lng, created_at
       FROM post_reports
       WHERE user_id = $1 AND post_id = ANY($2::text[])`,
      [viewerId, postIds],
    );
    for (const r of reports.rows) {
      reportsByPost.set(String(r.post_id), {
        label: String(r.location_label || "Unknown location"),
        lat: r.lat != null ? Number(r.lat) : null,
        lng: r.lng != null ? Number(r.lng) : null,
        createdAt: new Date(String(r.created_at)).toISOString(),
      });
    }
    if (mode === "detail") {
      for (const [pid, list] of likesByPost) {
        const mine = list.find((l) => l.user_id === viewerId);
        if (mine) myLikeByPost.set(pid, mine);
      }
    } else {
      const mine = await query<LikeRow>(
        `SELECT pl.post_id, pl.user_id, pl.location_label, pl.lat, pl.lng, pl.created_at, u.name
         FROM post_likes pl
         JOIN users u ON u.id = pl.user_id
         WHERE pl.user_id = $1 AND pl.post_id = ANY($2::text[])`,
        [viewerId, postIds],
      );
      for (const row of mine.rows) {
        myLikeByPost.set(String(row.post_id), row);
      }
    }
  }

  const livePostIds = ordered
    .filter((r) => {
      const t = String(r.type || "");
      return t === "live" || t === "press_meet";
    })
    .map((r) => String(r.id));

  const myJoinByPost = new Map<string, string>();
  const pendingByPost = new Map<string, number>();
  const joinersByPost = new Map<string, { id: string; name: string }[]>();

  if (livePostIds.length) {
    try {
      if (viewerId) {
        const mine = await query(
          `SELECT post_id, status FROM live_join_requests
           WHERE requester_id = $1 AND post_id = ANY($2::text[])`,
          [viewerId, livePostIds],
        );
        for (const row of mine.rows) {
          myJoinByPost.set(String(row.post_id), String(row.status));
        }
      }
      const pending = await query<{ post_id: string; c: number }>(
        `SELECT post_id, COUNT(*)::int AS c
         FROM live_join_requests
         WHERE post_id = ANY($1::text[]) AND status = 'pending'
         GROUP BY post_id`,
        [livePostIds],
      );
      for (const row of pending.rows) {
        pendingByPost.set(String(row.post_id), Number(row.c || 0));
      }
      const joiners = await query<{ post_id: string; id: string; name: string; rn: number }>(
        `SELECT post_id, id, name, rn FROM (
           SELECT j.post_id, u.id, u.name,
                  ROW_NUMBER() OVER (
                    PARTITION BY j.post_id
                    ORDER BY j.reviewed_at ASC NULLS LAST
                  ) AS rn
           FROM live_join_requests j
           JOIN users u ON u.id = j.requester_id
           WHERE j.post_id = ANY($1::text[]) AND j.status = 'approved'
         ) x
         WHERE rn <= 12`,
        [livePostIds],
      );
      for (const row of joiners.rows) {
        const pid = String(row.post_id);
        const list = joinersByPost.get(pid) || [];
        list.push({ id: String(row.id), name: String(row.name) });
        joinersByPost.set(pid, list);
      }
    } catch {
      /* table may be missing until migrate */
    }
  }

  return ordered.map((row) => {
    const postId = String(row.id);
    const likes = likesByPost.get(postId) || [];
    const comments = commentsByPost.get(postId) || [];
    const likeIds = mode === "detail" ? likes.map((l) => l.user_id) : [];
    const myLike = myLikeByPost.get(postId);
    const reportedFrom = reportsByPost.get(postId) || null;
    const recent = recentByPost.get(postId) || [];

    const post = mapPost(row, {
      likes: likeIds,
      comments:
        mode === "detail"
          ? comments.map((c) => ({
              id: String(c.id),
              authorId: String(c.author_id),
              body: String(c.body),
              createdAt: new Date(String(c.created_at)).toISOString(),
              author: c.author_name ? { name: String(c.author_name) } : null,
            }))
          : [],
    });

    const postType = String(row.type || "");
    const isLiveType = postType === "live" || postType === "press_meet";
    const isOnAir = isLiveType && !row.media_url && !row.live_ended;

    return {
      ...post,
      author: authors.get(String(row.author_id)) || null,
      likeCount: likeCountByPost.get(postId) || 0,
      commentCount: commentCountByPost.get(postId) || 0,
      likedByMe: Boolean(myLike),
      likedFrom: myLike?.location_label
        ? {
            label: String(myLike.location_label),
            lat: myLike.lat != null ? Number(myLike.lat) : null,
            lng: myLike.lng != null ? Number(myLike.lng) : null,
            createdAt: myLike.created_at
              ? new Date(String(myLike.created_at)).toISOString()
              : undefined,
          }
        : null,
      recentAppreciations: recent.map((l) => ({
        label: String(l.location_label),
        lat: l.lat != null ? Number(l.lat) : null,
        lng: l.lng != null ? Number(l.lng) : null,
        userName: l.name,
        createdAt: l.created_at
          ? new Date(String(l.created_at)).toISOString()
          : undefined,
      })),
      reportedByMe: Boolean(reportedFrom),
      reportedFrom,
      isOnAir,
      myJoinStatus: myJoinByPost.get(postId) || null,
      joinPendingCount: pendingByPost.get(postId) || 0,
      approvedJoiners: joinersByPost.get(postId) || [],
    };
  });
}

async function enrichPost(postId: string, viewerId?: string) {
  const [post] = await enrichPostsBatch([postId], viewerId, "detail");
  return post || null;
}

function mapJoinRequest(row: Record<string, unknown>): LiveJoinRequest {
  return {
    id: String(row.id),
    postId: String(row.post_id),
    requesterId: String(row.requester_id),
    hostId: String(row.host_id),
    status: row.status as LiveJoinRequest["status"],
    note: row.note ? String(row.note) : undefined,
    createdAt: new Date(String(row.created_at)).toISOString(),
    reviewedAt: row.reviewed_at ? new Date(String(row.reviewed_at)).toISOString() : undefined,
    requesterName: row.requester_name ? String(row.requester_name) : undefined,
    requesterPhone: row.requester_phone ? String(row.requester_phone) : undefined,
  };
}

/** Reject leftover join requests when a live ends and notify requesters */
async function closeLiveJoinRequests(postId: string) {
  try {
    const pending = await query(
      `UPDATE live_join_requests
       SET status = 'rejected', reviewed_at = NOW()
       WHERE post_id = $1 AND status = 'pending'
       RETURNING *`,
      [postId],
    );
    for (const row of pending.rows) {
      const userRes = await query(`SELECT name, phone FROM users WHERE id = $1`, [
        row.requester_id,
      ]);
      emitLiveJoinStatus(
        mapJoinRequest({
          ...row,
          requester_name: userRes.rows[0]?.name,
          requester_phone: userRes.rows[0]?.phone,
        }),
      );
    }
  } catch {
    /* table may be missing until migrate */
  }
}

function locationClauses(
  district?: unknown,
  mandal?: unknown,
): { sql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (typeof district === "string" && district) {
    params.push(district);
    clauses.push(`LOWER(district) = LOWER($${params.length})`);
  }
  if (typeof mandal === "string" && mandal) {
    params.push(mandal);
    clauses.push(`LOWER(mandal) = LOWER($${params.length})`);
  }
  return {
    sql: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "",
    params,
  };
}

/** Apply likedByMe / reportedByMe / join status on a shared cached page. */
async function overlayViewerFeedState(
  posts: Record<string, unknown>[],
  viewerId: string,
): Promise<Record<string, unknown>[]> {
  const postIds = posts
    .map((p) => String(p.id || ""))
    .filter((id) => id && !id.includes(":"));
  if (!postIds.length) return posts;

  const likeMap = new Map<
    string,
    { label: string | null; lat: number | null; lng: number | null; createdAt?: string }
  >();
  const likes = await query<{
    post_id: string;
    location_label: string | null;
    lat: number | null;
    lng: number | null;
    created_at: string;
  }>(
    `SELECT post_id, location_label, lat, lng, created_at
     FROM post_likes
     WHERE user_id = $1 AND post_id = ANY($2::text[])`,
    [viewerId, postIds],
  );
  for (const row of likes.rows) {
    likeMap.set(String(row.post_id), {
      label: row.location_label ? String(row.location_label) : null,
      lat: row.lat != null ? Number(row.lat) : null,
      lng: row.lng != null ? Number(row.lng) : null,
      createdAt: row.created_at
        ? new Date(String(row.created_at)).toISOString()
        : undefined,
    });
  }

  const reportMap = new Map<
    string,
    { label: string; lat?: number | null; lng?: number | null; createdAt?: string }
  >();
  const reports = await query(
    `SELECT post_id, location_label, lat, lng, created_at
     FROM post_reports
     WHERE user_id = $1 AND post_id = ANY($2::text[])`,
    [viewerId, postIds],
  );
  for (const row of reports.rows) {
    reportMap.set(String(row.post_id), {
      label: String(row.location_label || "Unknown location"),
      lat: row.lat != null ? Number(row.lat) : null,
      lng: row.lng != null ? Number(row.lng) : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
    });
  }

  const joinMap = new Map<string, string>();
  try {
    const joins = await query(
      `SELECT post_id, status FROM live_join_requests
       WHERE requester_id = $1 AND post_id = ANY($2::text[])`,
      [viewerId, postIds],
    );
    for (const row of joins.rows) {
      joinMap.set(String(row.post_id), String(row.status));
    }
  } catch {
    /* table may be missing */
  }

  return posts.map((post) => {
    const id = String(post.id || "");
    if (!id || id.includes(":")) return post;
    const like = likeMap.get(id);
    const report = reportMap.get(id);
    return {
      ...post,
      likedByMe: Boolean(like),
      likedFrom: like?.label
        ? {
            label: like.label,
            lat: like.lat,
            lng: like.lng,
            createdAt: like.createdAt,
          }
        : null,
      reportedByMe: Boolean(report),
      reportedFrom: report || null,
      myJoinStatus: joinMap.get(id) || null,
    };
  });
}

router.get("/", optionalAuth, async (req: AuthRequest, res) => {
  const { district, mandal, type, q, circleId, cursor, limit: limitRaw } = req.query;
  const limit = parseFeedLimit(limitRaw, 20);
  const cacheKey = feedCacheKey({
    district,
    mandal,
    type,
    circleId,
    q,
    cursor,
    limit,
  });

  const cached = await getCachedFeed(cacheKey);
  if (cached) {
    const posts = req.userId
      ? await overlayViewerFeedState(cached.posts, req.userId)
      : cached.posts;
    res.setHeader("X-Feed-Cache", "HIT");
    res.json({
      posts,
      nextCursor: cached.nextCursor,
      hasMore: cached.hasMore,
    });
    return;
  }

  const cursorKey = decodeFeedCursor(cursor);
  const isFirstPage = !cursorKey;
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (typeof district === "string" && district) {
    params.push(district);
    clauses.push(`LOWER(district) = LOWER($${params.length})`);
  }
  if (typeof mandal === "string" && mandal) {
    params.push(mandal);
    clauses.push(`LOWER(mandal) = LOWER($${params.length})`);
  }
  if (typeof type === "string" && type) {
    params.push(type);
    clauses.push(`type = $${params.length}`);
  }
  if (typeof circleId === "string" && circleId) {
    params.push(circleId);
    clauses.push(`circle_id = $${params.length}`);
  }
  if (typeof q === "string" && q.trim()) {
    params.push(`%${q.trim()}%`);
    clauses.push(`(title ILIKE $${params.length} OR body ILIKE $${params.length})`);
  }

  clauses.push(`COALESCE(hidden, false) = false`);

  if (cursorKey) {
    params.push(cursorKey.t, cursorKey.i);
    clauses.push(
      `(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::text)`,
    );
  }

  const typeFilter = typeof type === "string" && type ? type : "";
  const includePosts = !typeFilter || !["job", "event", "civic"].includes(typeFilter);

  let pageRows: { id: string; created_at: string | Date }[] = [];
  let nextCursor: string | null = null;

  if (includePosts) {
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const pageParams = [...params, limit + 1];
    const rows = await query<{ id: string; created_at: string | Date }>(
      `SELECT id, created_at FROM posts ${where}
       ORDER BY created_at DESC, id DESC
       LIMIT $${pageParams.length}`,
      pageParams,
    );
    pageRows = rows.rows.slice(0, limit);
    const hasMorePosts = rows.rows.length > limit;
    nextCursor =
      hasMorePosts && pageRows.length
        ? encodeFeedCursor(
            pageRows[pageRows.length - 1].created_at as string | Date,
            String(pageRows[pageRows.length - 1].id),
          )
        : null;
  }

  const posts: Record<string, unknown>[] = [];

  if (includePosts && pageRows.length) {
    // Build shared/public enrich (no viewer) so the page can be cached for the district.
    const enriched = await enrichPostsBatch(
      pageRows.map((r) => String(r.id)),
      undefined,
      "list",
    );
    for (const item of enriched) {
      posts.push({
        ...item,
        sourceModule: "post",
      });
    }
  }

  // Mix-ins only on the first page so cursor pages stay posts-only and do not repeat jobs/events.
  const mixInLimit = 8;

  // Mix local Jobs / Events / Civic into the same Way2News-style feed (first page only)
  const wantJobs = !typeFilter || typeFilter === "job";
  const wantEvents = !typeFilter || typeFilter === "event";
  const wantCivic = !typeFilter || typeFilter === "civic";
  const wantAlerts = !typeFilter || typeFilter === "alert";
  const wantClassifieds = !typeFilter || typeFilter === "classified";
  const loc = locationClauses(district, mandal);

  if (isFirstPage && wantJobs && !circleId) {
    try {
      const jobWhere = loc.sql
        ? `${loc.sql} AND jobs.status = 'approved'`
        : `WHERE jobs.status = 'approved'`;
      const jobRows = await query(
        `SELECT * FROM jobs ${jobWhere} ORDER BY created_at DESC LIMIT ${mixInLimit}`,
        loc.params,
      );
      for (const row of jobRows.rows) {
        const job = mapJob(row);
        if (typeof q === "string" && q.trim()) {
          const hay = `${job.title} ${job.company} ${job.description}`.toLowerCase();
          if (!hay.includes(q.trim().toLowerCase())) continue;
        }
        posts.push({
          id: `job:${job.id}`,
          authorId: job.postedBy,
          type: "job",
          title: job.title,
          body: [job.company, job.salary ? `Salary: ${job.salary}` : "", job.description]
            .filter(Boolean)
            .join("\n"),
          mediaUrl: job.mediaUrl,
          mediaUrls: job.mediaUrls,
          location: job.location,
          language: "en",
          likes: [],
          comments: [],
          reportCount: 0,
          verifiedLocal: true,
          createdAt: job.createdAt,
          author: { name: job.company },
          likeCount: 0,
          commentCount: 0,
          likedByMe: false,
          sourceModule: "job",
          href: "/app/jobs",
          salary: job.salary,
        });
      }
    } catch {
      /* jobs.status may be missing on older DBs — skip mix-in */
    }
  }

  if (isFirstPage && wantEvents && !circleId) {
    const eventRows = await query(
      `SELECT * FROM events ${loc.sql} ORDER BY created_at DESC LIMIT ${mixInLimit}`,
      loc.params,
    );
    for (const row of eventRows.rows) {
      const event = mapEvent(row);
      if (typeof q === "string" && q.trim()) {
        const hay = `${event.title} ${event.venue} ${event.description}`.toLowerCase();
        if (!hay.includes(q.trim().toLowerCase())) continue;
      }
      posts.push({
        id: `event:${event.id}`,
        authorId: event.organizerId,
        type: "event",
        title: event.title,
        body: [`Venue: ${event.venue}`, event.description].join("\n"),
        mediaUrl: event.mediaUrl,
        mediaUrls: event.mediaUrls,
        location: event.location,
        language: "en",
        likes: [],
        comments: [],
        reportCount: 0,
        verifiedLocal: true,
        createdAt: event.createdAt,
        author: { name: "Local event" },
        likeCount: 0,
        commentCount: 0,
        likedByMe: false,
        sourceModule: "event",
        href: "/app/events",
        venue: event.venue,
        startsAt: event.startsAt,
      });
    }
  }

  if (isFirstPage && wantAlerts && !circleId) {
    try {
      const alertClauses: string[] = [];
      const alertParams: unknown[] = [];
      if (typeof district === "string" && district) {
        alertParams.push(district);
        alertClauses.push(`LOWER(a.district) = LOWER($${alertParams.length})`);
      }
      if (typeof mandal === "string" && mandal) {
        alertParams.push(mandal);
        alertClauses.push(`LOWER(a.mandal) = LOWER($${alertParams.length})`);
      }
      const alertSql = alertClauses.length ? `WHERE ${alertClauses.join(" AND ")}` : "";
      const alertRows = await query(
        `SELECT a.*, u.name AS author_name, u.verified AS author_verified
         FROM local_alerts a
         LEFT JOIN users u ON u.id = a.author_id
         ${alertSql}
         ORDER BY a.created_at DESC LIMIT ${mixInLimit}`,
        alertParams,
      );
      for (const row of alertRows.rows) {
        const title = String(row.title);
        const body = String(row.body);
        if (typeof q === "string" && q.trim()) {
          const hay = `${title} ${body}`.toLowerCase();
          if (!hay.includes(q.trim().toLowerCase())) continue;
        }
        posts.push({
          id: `alert:${row.id}`,
          authorId: row.author_id ? String(row.author_id) : "",
          type: "alert",
          title: `⚠ ${title}`,
          body,
          location: {
            state: String(row.state),
            district: String(row.district),
            mandal: String(row.mandal || ""),
            village: String(row.village || ""),
          },
          language: "en",
          likes: [],
          comments: [],
          reportCount: 0,
          verifiedLocal: Boolean(row.author_verified),
          createdAt: new Date(String(row.created_at)).toISOString(),
          author: {
            name: row.author_name ? String(row.author_name) : "Local alert",
            verified: Boolean(row.author_verified),
          },
          likeCount: 0,
          commentCount: 0,
          likedByMe: false,
          sourceModule: "alert",
          href: "/app/alerts",
          severity: String(row.severity || "info"),
          alertKind: String(row.kind || "general"),
        });
      }
    } catch {
      /* table may be missing until migrate */
    }
  }

  if (isFirstPage && wantClassifieds && !circleId) {
    try {
      const cClauses: string[] = [`c.status = 'approved'`];
      const cParams: unknown[] = [];
      if (typeof district === "string" && district) {
        cParams.push(district);
        cClauses.push(`LOWER(c.district) = LOWER($${cParams.length})`);
      }
      if (typeof mandal === "string" && mandal) {
        cParams.push(mandal);
        cClauses.push(`LOWER(c.mandal) = LOWER($${cParams.length})`);
      }
      const cRows = await query(
        `SELECT c.*, u.name AS poster_name, u.verified AS poster_verified
         FROM classifieds c
         LEFT JOIN users u ON u.id = c.posted_by
         WHERE ${cClauses.join(" AND ")}
         ORDER BY c.created_at DESC LIMIT ${mixInLimit}`,
        cParams,
      );
      for (const row of cRows.rows) {
        const title = String(row.title);
        const description = String(row.description);
        if (typeof q === "string" && q.trim()) {
          const hay = `${title} ${description}`.toLowerCase();
          if (!hay.includes(q.trim().toLowerCase())) continue;
        }
        let mediaUrls: string[] = [];
        try {
          const raw = row.media_urls;
          if (Array.isArray(raw)) mediaUrls = raw.map(String);
          else if (typeof raw === "string") mediaUrls = JSON.parse(raw);
        } catch {
          mediaUrls = [];
        }
        posts.push({
          id: `classified:${row.id}`,
          authorId: row.posted_by ? String(row.posted_by) : "",
          type: "classified",
          title,
          body: [row.price ? `₹ ${row.price}` : "", description].filter(Boolean).join("\n"),
          mediaUrl: row.media_url ? String(row.media_url) : mediaUrls[0],
          mediaUrls,
          location: {
            state: String(row.state),
            district: String(row.district),
            mandal: String(row.mandal || ""),
            village: String(row.village || ""),
          },
          language: "en",
          likes: [],
          comments: [],
          reportCount: 0,
          verifiedLocal: Boolean(row.poster_verified),
          createdAt: new Date(String(row.created_at)).toISOString(),
          author: {
            name: row.poster_name ? String(row.poster_name) : "Classified",
            verified: Boolean(row.poster_verified),
          },
          likeCount: 0,
          commentCount: 0,
          likedByMe: false,
          sourceModule: "classified",
          href: "/app/classifieds",
          salary: row.price ? String(row.price) : undefined,
        });
      }
    } catch {
      /* table may be missing until migrate */
    }
  }

  if (isFirstPage && wantCivic && !circleId) {
    const civicRows = await query(
      `SELECT * FROM civic_reports ${loc.sql} ORDER BY created_at DESC LIMIT ${mixInLimit}`,
      loc.params,
    );
    for (const row of civicRows.rows) {
      const report = mapCivic(row);
      if (typeof q === "string" && q.trim()) {
        const hay = `${report.title} ${report.category} ${report.description}`.toLowerCase();
        if (!hay.includes(q.trim().toLowerCase())) continue;
      }
      posts.push({
        id: `civic:${report.id}`,
        authorId: report.userId,
        type: "civic",
        title: report.title,
        body: report.description,
        mediaUrl: report.mediaUrl,
        mediaUrls: report.mediaUrls,
        location: report.location,
        language: "en",
        likes: [],
        comments: [],
        reportCount: 0,
        verifiedLocal: false,
        createdAt: report.createdAt,
        author: { name: report.category },
        likeCount: 0,
        commentCount: 0,
        likedByMe: false,
        sourceModule: "civic",
        href: "/app/civic",
        civicStatus: report.status,
        category: report.category,
      });
    }
  }

  // Approved / live press meets & broadcasts (merged with local feed)
  if (
    isFirstPage &&
    (!typeFilter || typeFilter === "live" || typeFilter === "press_meet") &&
    !circleId
  ) {
    try {
      const liveClauses = [
        `s.status IN ('approved', 'live')`,
        `s.scheduled_at >= NOW() - INTERVAL '6 hours'`,
      ];
      const liveParams: unknown[] = [];
      if (typeof district === "string" && district) {
        liveParams.push(district);
        liveClauses.push(`LOWER(s.district) = LOWER($${liveParams.length})`);
      }
      if (typeof mandal === "string" && mandal) {
        liveParams.push(mandal);
        liveClauses.push(`LOWER(s.mandal) = LOWER($${liveParams.length})`);
      }
      const liveRows = await query(
        `SELECT s.*, u.name AS host_name
         FROM live_sessions s
         LEFT JOIN users u ON u.id = s.host_id
         WHERE ${liveClauses.join(" AND ")}
         ORDER BY CASE WHEN s.status = 'live' THEN 0 ELSE 1 END, s.scheduled_at ASC
         LIMIT ${mixInLimit}`,
        liveParams,
      );
      for (const row of liveRows.rows) {
        const session = mapLiveSession(row);
        if (typeof q === "string" && q.trim()) {
          const hay = `${session.title} ${session.description} ${session.kind}`.toLowerCase();
          if (!hay.includes(q.trim().toLowerCase())) continue;
        }
        const kindLabel = session.kind === "press_meet" ? "Press meet" : "Live";
        posts.push({
          id: `live:${session.id}`,
          authorId: session.hostId,
          type: session.kind,
          title: session.title,
          body: [
            session.description,
            `${kindLabel} · ${new Date(session.scheduledAt).toLocaleString()}`,
            session.status === "live" ? "On air now" : "Scheduled — waiting to start",
          ]
            .filter(Boolean)
            .join("\n"),
          mediaUrl: session.mediaUrl,
          location: session.location,
          language: "en",
          likes: [],
          comments: [],
          reportCount: 0,
          verifiedLocal: true,
          createdAt:
            session.status === "live" ? session.startedAt || session.createdAt : session.scheduledAt,
          author: { name: session.hostName || kindLabel },
          likeCount: 0,
          commentCount: 0,
          likedByMe: false,
          sourceModule: "live",
          href: "/app",
          startsAt: session.scheduledAt,
          civicStatus: session.status,
          category: session.kind,
        });
      }
    } catch {
      /* live_sessions missing until migrate — skip mix-in */
    }
  }

  posts.sort(
    (a, b) =>
      +new Date(String(b.createdAt || 0)) - +new Date(String(a.createdAt || 0)),
  );

  const publicPayload = {
    posts: toPublicFeedPosts(posts),
    nextCursor,
    hasMore: Boolean(nextCursor),
  };
  await setCachedFeed(cacheKey, publicPayload);

  const outPosts = req.userId
    ? await overlayViewerFeedState(publicPayload.posts, req.userId)
    : publicPayload.posts;

  res.setHeader("X-Feed-Cache", "MISS");
  res.json({
    posts: outPosts,
    nextCursor: publicPayload.nextCursor,
    hasMore: publicPayload.hasMore,
  });
});

/** Full post detail — likes + comments arrays (feed list returns counts only). */
router.get("/:id", optionalAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id || "");
  if (!postId || postId.includes(":")) {
    return res.status(404).json({ error: "Post not found" });
  }
  const row = await query(`SELECT id, hidden FROM posts WHERE id = $1`, [postId]);
  if (!row.rowCount || Boolean(row.rows[0].hidden)) {
    return res.status(404).json({ error: "Post not found" });
  }
  const post = await enrichPost(postId, req.userId);
  if (!post) return res.status(404).json({ error: "Post not found" });
  res.json({ post: { ...post, sourceModule: "post" } });
});

const mediaPath = z
  .string()
  .url()
  .or(z.string().regex(/^\/uploads\/[A-Za-z0-9._-]+$/));

const createSchema = z.object({
  title: z.string().min(3),
  body: z.string().min(3),
  type: z
    .enum(["news", "incident", "job", "event", "civic", "general", "video", "live", "press_meet"])
    .default("general"),
  circleId: z.string().optional(),
  mediaUrl: mediaPath.optional(),
  mediaUrls: z.array(mediaPath).max(6).optional(),
  language: z.enum(["en", "te", "hi"]).default("en"),
});

const POSTING_ROLES = new Set(["reporter", "admin", "super_admin", "politician"]);

router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  if (!userRes.rowCount) return res.status(404).json({ error: "User not found" });
  const user = userRes.rows[0];
  const role = String(user.role || "citizen");
  if (!POSTING_ROLES.has(role)) {
    return res.status(403).json({
      error: "Only reporters and admins can publish to the feed. Ask a super admin for access.",
    });
  }

  const postType = parsed.data.type;
  if (role === "politician" && (postType === "live" || postType === "press_meet")) {
    return res.status(403).json({
      error:
        "Politicians must schedule Live / Press meet at least 5 minutes ahead and get admin approval first.",
    });
  }
  const mediaUrls = Array.from(
    new Set(
      [
        ...(parsed.data.mediaUrls || []),
        ...(parsed.data.mediaUrl ? [parsed.data.mediaUrl] : []),
      ].filter(Boolean),
    ),
  ).slice(0, 6);
  const primaryMedia = mediaUrls[0] || null;

  // Live can start on the feed before media is attached; video still needs a file.
  if (postType === "video" && !primaryMedia) {
    return res.status(400).json({ error: "Video posts need a video file." });
  }

  const id = nanoid();
  const verifiedLocal =
    Boolean(user.verified) ||
    role === "reporter" ||
    role === "admin" ||
    role === "super_admin";

  await query(
    `INSERT INTO posts
      (id, author_id, circle_id, type, title, body, media_url, media_urls, state, district, mandal, village, language, verified_local)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14)`,
    [
      id,
      user.id,
      parsed.data.circleId || null,
      postType,
      parsed.data.title,
      parsed.data.body,
      primaryMedia,
      JSON.stringify(mediaUrls),
      user.state,
      user.district,
      user.mandal,
      user.village,
      parsed.data.language,
      verifiedLocal,
    ],
  );

  const post = await enrichPost(id, req.userId);
  await invalidateFeedCache(String(user.district || ""));

  if (post) {
    emitPostCreated(post);
  }

  if (
    post &&
    (postType === "live" || postType === "press_meet") &&
    !parsed.data.mediaUrl
  ) {
    emitLiveStarted({
      postId: id,
      title: parsed.data.title,
      body: parsed.data.body,
      type: postType,
      hostId: String(user.id),
      hostName: String(user.name || "Reporter"),
      district: String(user.district || ""),
      createdAt: new Date().toISOString(),
      isOnAir: true,
    });
  }

  res.status(201).json({ post });
});

const mediaPatchSchema = z.object({
  mediaUrl: z
    .string()
    .url()
    .or(z.string().regex(/^\/uploads\/[A-Za-z0-9._-]+$/)),
  title: z.string().min(3).optional(),
  body: z.string().min(3).optional(),
});

/** Author attaches camera clip after going live on the feed */
router.patch("/:id/media", requireAuth, async (req: AuthRequest, res) => {
  const parsed = mediaPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "mediaUrl is required" });

  const postId = String(req.params.id);
  const postRes = await query(
    `SELECT id, author_id, type, district, live_ended FROM posts WHERE id = $1`,
    [postId],
  );
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  if (String(postRes.rows[0].author_id) !== req.userId) {
    return res.status(403).json({ error: "Only the author can update this post" });
  }

  const row = postRes.rows[0];
  const type = String(row.type || "");
  const isLiveType = type === "live" || type === "press_meet";

  await query(
    `UPDATE posts
     SET media_url = $2,
         title = COALESCE($3, title),
         body = COALESCE($4, body),
         live_ended = CASE WHEN $5 THEN TRUE ELSE live_ended END
     WHERE id = $1`,
    [
      postId,
      parsed.data.mediaUrl,
      parsed.data.title || null,
      parsed.data.body || null,
      isLiveType,
    ],
  );

  const post = await enrichPost(postId, req.userId);
  await invalidateFeedCache(String(row.district || ""));
  if (isLiveType && !row.live_ended) {
    await closeLiveJoinRequests(postId);
    emitLiveEnded({
      postId,
      hostId: String(row.author_id),
      district: String(row.district || ""),
    });
  }
  if (post) emitPostUpdated(post);
  res.json({ post });
});

/** Host marks live as ended (before optionally sharing the clip) */
router.post("/:id/end-live", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const postRes = await query(
    `SELECT id, author_id, type, district, media_url, live_ended FROM posts WHERE id = $1`,
    [postId],
  );
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  const row = postRes.rows[0];
  if (String(row.author_id) !== req.userId) {
    return res.status(403).json({ error: "Only the host can end this live" });
  }
  const type = String(row.type || "");
  if (type !== "live" && type !== "press_meet") {
    return res.status(400).json({ error: "Not a live post" });
  }

  if (!row.live_ended) {
    await query(`UPDATE posts SET live_ended = TRUE WHERE id = $1`, [postId]);
    await closeLiveJoinRequests(postId);
    emitLiveEnded({
      postId,
      hostId: String(row.author_id),
      district: String(row.district || ""),
    });
  }

  const post = await enrichPost(postId, req.userId);
  await invalidateFeedCache(String(row.district || ""));
  if (post) emitPostUpdated(post);
  res.json({ post, message: "Live ended" });
});

/** Author or admin removes a feed post (including live / old posts) */
router.delete("/:id", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  if (postId.includes(":")) {
    return res.status(400).json({ error: "Delete this item from its own module" });
  }

  const postRes = await query(
    `SELECT id, author_id, type, district, live_ended FROM posts WHERE id = $1`,
    [postId],
  );
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  const row = postRes.rows[0];

  const actorRes = await query(`SELECT role FROM users WHERE id = $1`, [req.userId]);
  const role = String(actorRes.rows[0]?.role || "citizen");
  const isAuthor = String(row.author_id) === req.userId;
  const isAdmin = role === "admin" || role === "super_admin";
  if (!isAuthor && !isAdmin) {
    return res.status(403).json({ error: "Only the author or an admin can delete this post" });
  }

  const type = String(row.type || "");
  if ((type === "live" || type === "press_meet") && !row.live_ended) {
    await closeLiveJoinRequests(postId);
    emitLiveEnded({
      postId,
      hostId: String(row.author_id),
      district: String(row.district || ""),
    });
  }

  await query(`DELETE FROM posts WHERE id = $1`, [postId]);
  await invalidateFeedCache(String(row.district || ""));
  emitPostDeleted({ postId });
  res.json({ ok: true, postId });
});

router.post("/:id/like", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const location = actionLocationSchema.parse(req.body.location);

  const exists = await query(`SELECT id FROM posts WHERE id = $1`, [postId]);
  if (!exists.rowCount) return res.status(404).json({ error: "Post not found" });

  const liked = await query(
    `SELECT 1 FROM post_likes WHERE post_id = $1 AND user_id = $2`,
    [postId, req.userId],
  );

  if (liked.rowCount) {
    await query(`DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2`, [
      postId,
      req.userId,
    ]);
  } else {
    await query(
      `INSERT INTO post_likes (post_id, user_id, lat, lng, location_label, created_at)
       VALUES ($1,$2,$3,$4,$5,NOW())`,
      [
        postId,
        req.userId,
        location?.lat ?? null,
        location?.lng ?? null,
        location?.label || null,
      ],
    );
  }

  const nowLiked = !liked.rowCount;
  const enriched = await enrichPost(postId, req.userId);
  const likeCount = Number(enriched?.likeCount ?? 0);
  const recentAppreciations = Array.isArray(enriched?.recentAppreciations)
    ? enriched.recentAppreciations
    : [];
  emitPostLiked({
    postId,
    userId: String(req.userId),
    liked: nowLiked,
    likeCount,
    recentAppreciations,
  });
  res.json({
    likedByMe: nowLiked,
    likeCount,
    likedFrom: enriched?.likedFrom ?? null,
    recentAppreciations,
  });
});

router.post("/:id/comments", requireAuth, async (req: AuthRequest, res) => {
  const body = String(req.body.body || "").trim();
  if (body.length < 1) return res.status(400).json({ error: "Comment required" });

  const postId = String(req.params.id);
  const exists = await query(`SELECT id FROM posts WHERE id = $1`, [postId]);
  if (!exists.rowCount) return res.status(404).json({ error: "Post not found" });

  const id = nanoid();
  await query(
    `INSERT INTO post_comments (id, post_id, author_id, body) VALUES ($1,$2,$3,$4)`,
    [id, postId, req.userId, body],
  );

  const author = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM post_comments WHERE post_id = $1`,
    [postId],
  );
  const comment = {
    id,
    authorId: req.userId,
    body,
    createdAt: new Date().toISOString(),
    author: author.rowCount ? publicUserFromRow(author.rows[0]) : null,
  };
  const commentCount = Number(countRes.rows[0]?.count || 0);
  emitPostCommented({ postId, comment, commentCount });
  res.status(201).json({ comment, commentCount });
});

router.post("/:id/report", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const location = actionLocationSchema.parse(req.body.location);
  const reason = String(req.body.reason || "").trim() || null;

  const exists = await query(`SELECT id FROM posts WHERE id = $1`, [postId]);
  if (!exists.rowCount) return res.status(404).json({ error: "Post not found" });

  const already = await query(
    `SELECT id FROM post_reports WHERE post_id = $1 AND user_id = $2`,
    [postId, req.userId],
  );
  if (already.rowCount) {
    const enriched = await enrichPost(postId, req.userId);
    return res.json({
      ok: true,
      message: "You already reported this post.",
      reportedFrom: enriched?.reportedFrom ?? null,
    });
  }

  await query(
    `INSERT INTO post_reports (id, post_id, user_id, lat, lng, location_label, reason)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      nanoid(),
      postId,
      req.userId,
      location?.lat ?? null,
      location?.lng ?? null,
      location?.label || null,
      reason,
    ],
  );
  await query(`UPDATE posts SET report_count = report_count + 1 WHERE id = $1`, [postId]);

  const enriched = await enrichPost(postId, req.userId);
  emitPostReported({
    postId,
    reportCount: Number(enriched?.reportCount ?? 0),
  });
  res.json({
    ok: true,
    message: "Thanks — our team will review this post.",
    reportedFrom: enriched?.reportedFrom ?? null,
  });
});

/** Viewer asks to join an on-air live */
router.post("/:id/join-request", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const note = String(req.body.note || "").trim().slice(0, 200) || null;

  const postRes = await query(
    `SELECT id, author_id, type, media_url, live_ended FROM posts WHERE id = $1`,
    [postId],
  );
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  const post = postRes.rows[0];
  const type = String(post.type || "");
  if (type !== "live" && type !== "press_meet") {
    return res.status(400).json({ error: "Join requests are only for live posts" });
  }
  if (post.media_url || post.live_ended) {
    return res.status(400).json({ error: "This live has already ended" });
  }
  if (String(post.author_id) === req.userId) {
    return res.status(400).json({ error: "You are already the host" });
  }

  const existing = await query(
    `SELECT * FROM live_join_requests WHERE post_id = $1 AND requester_id = $2`,
    [postId, req.userId],
  );
  if (existing.rowCount) {
    const cur = mapJoinRequest(existing.rows[0]);
    if (cur.status === "pending" || cur.status === "approved") {
      return res.json({ request: cur, message: `Already ${cur.status}` });
    }
    const updated = await query(
      `UPDATE live_join_requests
       SET status = 'pending', note = $2, reviewed_at = NULL, created_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [cur.id, note],
    );
    const userRes = await query(`SELECT name, phone FROM users WHERE id = $1`, [req.userId]);
    const request = mapJoinRequest({
      ...updated.rows[0],
      requester_name: userRes.rows[0]?.name,
      requester_phone: userRes.rows[0]?.phone,
    });
    emitLiveJoinRequest(request);
    return res.json({ request, message: "Join request sent to the host" });
  }

  const id = nanoid();
  await query(
    `INSERT INTO live_join_requests (id, post_id, requester_id, host_id, status, note)
     VALUES ($1,$2,$3,$4,'pending',$5)`,
    [id, postId, req.userId, post.author_id, note],
  );
  const userRes = await query(`SELECT name, phone FROM users WHERE id = $1`, [req.userId]);
  const request = mapJoinRequest({
    id,
    post_id: postId,
    requester_id: req.userId,
    host_id: post.author_id,
    status: "pending",
    note,
    created_at: new Date().toISOString(),
    requester_name: userRes.rows[0]?.name,
    requester_phone: userRes.rows[0]?.phone,
  });
  emitLiveJoinRequest(request);
  res.status(201).json({ request, message: "Join request sent to the host" });
});

router.get("/:id/join-requests", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const postRes = await query(`SELECT author_id FROM posts WHERE id = $1`, [postId]);
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  const hostId = String(postRes.rows[0].author_id);
  const isHost = hostId === req.userId;

  const rows = isHost
    ? await query(
        `SELECT j.*, u.name AS requester_name, u.phone AS requester_phone
         FROM live_join_requests j
         JOIN users u ON u.id = j.requester_id
         WHERE j.post_id = $1
         ORDER BY
           CASE j.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
           j.created_at ASC`,
        [postId],
      )
    : await query(
        `SELECT j.*, u.name AS requester_name, u.phone AS requester_phone
         FROM live_join_requests j
         JOIN users u ON u.id = j.requester_id
         WHERE j.post_id = $1 AND j.requester_id = $2`,
        [postId, req.userId],
      );

  res.json({ requests: rows.rows.map((r) => mapJoinRequest(r)), isHost });
});

const joinStatusSchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

router.patch("/:id/join-requests/:requestId", requireAuth, async (req: AuthRequest, res) => {
  const parsed = joinStatusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid status" });

  const postId = String(req.params.id);
  const requestId = String(req.params.requestId);

  const postRes = await query(
    `SELECT author_id, media_url, type, live_ended FROM posts WHERE id = $1`,
    [postId],
  );
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  if (String(postRes.rows[0].author_id) !== req.userId) {
    return res.status(403).json({ error: "Only the host can approve join requests" });
  }
  if (postRes.rows[0].media_url || postRes.rows[0].live_ended) {
    return res.status(400).json({ error: "This live has already ended" });
  }

  const result = await query(
    `UPDATE live_join_requests
     SET status = $2, reviewed_at = NOW()
     WHERE id = $1 AND post_id = $3 AND status = 'pending'
     RETURNING *`,
    [requestId, parsed.data.status, postId],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Pending request not found" });

  const userRes = await query(`SELECT name, phone FROM users WHERE id = $1`, [
    result.rows[0].requester_id,
  ]);
  const request = mapJoinRequest({
    ...result.rows[0],
    requester_name: userRes.rows[0]?.name,
    requester_phone: userRes.rows[0]?.phone,
  });
  emitLiveJoinStatus(request);
  res.json({ request });
});

export default router;
