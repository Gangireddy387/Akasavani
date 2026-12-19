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
import { query, withTransaction } from "../../shared/database/postgres.js";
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
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import { toIsoTimestamp } from "../../shared/time/isoTimestamp.js";
import { canonicalizeUploadRef } from "../../shared/security/uploadPath.js";
import { recordPostView, togglePostLike } from "./engagementWrites.js";
import { appendPublicOnlySampleFilter } from "../../shared/sampleData/sampleVisibility.js";
import { canAccessPost, isCircleMember } from "../../shared/circles/membership.js";
import { blockedUserIds, isBlockedEitherWay } from "../../shared/safety/blocks.js";
import { loadViewerSampleFeedCards } from "../../shared/sampleData/viewerSampleFeed.js";
import {
  encodeFeedCursor,
  decodeFeedCursor,
  parseFeedLimit,
} from "./feed.cursor.js";
import {
  decodeOpaqueCursor,
  encodeOpaqueCursor,
} from "../../shared/http/keysetCursor.js";
import { followedUserIds, viewedPostIds } from "../../shared/follows/follows.js";
import {
  RANK_MIXIN_CAP,
  RANK_POST_CAP,
  appendTextSearch,
  compareRanked,
  parseFeedMode,
  type FeedMode,
  type RankContext,
} from "./feedRank.js";
import {
  recalculateAuthorTrust,
  recalculateTrustScore,
  shouldMarkVerifiedLocal,
} from "../../shared/trust/trustScore.js";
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
  const commentCountByPost = new Map<string, number>();
  const commentsByPost = new Map<string, CommentRow[]>();
  const viewCountByPost = new Map<string, number>();

  // List mode: counters live on posts (write path keeps them warm) — no COUNT(*) fan-out.
  for (const row of ordered) {
    const pid = String(row.id);
    likeCountByPost.set(pid, Number(row.like_count ?? 0));
    commentCountByPost.set(pid, Number(row.comment_count ?? 0));
    viewCountByPost.set(pid, Number(row.view_count ?? 0));
  }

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
      viewCount: viewCountByPost.get(postId) || 0,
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
    createdAt: toIsoTimestamp(row.created_at),
    reviewedAt: row.reviewed_at ? toIsoTimestamp(row.reviewed_at) : undefined,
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

function mixInHref(module: "job" | "event" | "civic" | "alert" | "classified", id: string) {
  const path: Record<typeof module, string> = {
    job: "/app/jobs",
    event: "/app/events",
    civic: "/app/civic",
    alert: "/app/alerts",
    classified: "/app/classifieds",
  };
  return `${path[module]}?id=${encodeURIComponent(id)}`;
}

function feedCardMatchesQuery(
  card: { title?: unknown; body?: unknown },
  q: unknown,
) {
  if (typeof q !== "string" || !q.trim()) return true;
  const hay = `${String(card.title || "")} ${String(card.body || "")}`.toLowerCase();
  return hay.includes(q.trim().toLowerCase());
}

type MixOffsets = {
  j: number;
  e: number;
  c: number;
  a: number;
  l: number;
  v: number;
};

const EMPTY_MIX_OFFSETS: MixOffsets = { j: 0, e: 0, c: 0, a: 0, l: 0, v: 0 };

function asOffset(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(500, Math.floor(n));
}

function decodeRankCursor(raw: unknown): { asOf: string; offset: number } | null {
  const parsed = decodeOpaqueCursor(raw);
  if (!parsed || parsed.k !== "fy") return null;
  const asOf = typeof parsed.a === "string" ? parsed.a : "";
  if (!asOf || Number.isNaN(Date.parse(asOf))) return null;
  return { asOf, offset: asOffset(parsed.o) };
}

function decodeMixOffsets(raw: unknown, hasCursor: boolean): MixOffsets {
  const parsed = decodeOpaqueCursor(raw);
  if (!parsed) {
    return hasCursor
      ? { j: 999, e: 999, c: 999, a: 999, l: 999, v: 999 }
      : { ...EMPTY_MIX_OFFSETS };
  }
  if (parsed.k === "fy") return { ...EMPTY_MIX_OFFSETS };
  if (!hasCursor) return { ...EMPTY_MIX_OFFSETS };
  const hasMix =
    parsed.j != null ||
    parsed.e != null ||
    parsed.c != null ||
    parsed.a != null ||
    parsed.l != null ||
    parsed.v != null;
  if (!hasMix) {
    return { j: 999, e: 999, c: 999, a: 999, l: 999, v: 999 };
  }
  return {
    j: asOffset(parsed.j),
    e: asOffset(parsed.e),
    c: asOffset(parsed.c),
    a: asOffset(parsed.a),
    l: asOffset(parsed.l),
    v: asOffset(parsed.v),
  };
}

function encodeLatestCursor(
  at: string | Date,
  id: string,
  offsets: MixOffsets,
): string {
  return encodeOpaqueCursor({
    t: toIsoTimestamp(at),
    i: id,
    ...offsets,
  });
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
        ? toIsoTimestamp(row.created_at)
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
      createdAt: toIsoTimestamp(row.created_at),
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

  const followed = new Set(await followedUserIds(viewerId));

  return posts.map((post) => {
    const id = String(post.id || "");
    const authorId = String((post as { authorId?: string }).authorId || "");
    const followedByMe = Boolean(authorId && authorId !== viewerId && followed.has(authorId));
    if (!id || id.includes(":")) {
      return { ...post, followedByMe };
    }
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
      followedByMe,
    };
  });
}

router.get("/", optionalAuth, publicReadRateLimit, async (req: AuthRequest, res) => {
  const { mandal, type, q, circleId, cursor, limit: limitRaw } = req.query;
  let district = String(req.query.district || "").trim();
  const nationwide = String(req.query.scope || "") === "all";
  const circleScope = String(circleId || "").trim();
  const feedMode: FeedMode = circleScope ? "latest" : parseFeedMode(req.query.mode);
  const searchQ = typeof q === "string" ? q.trim() : "";
  const rankCursor = decodeRankCursor(cursor);
  const rankedPath =
    !circleScope && (feedMode === "forYou" || feedMode === "following" || Boolean(searchQ));
  if (feedMode === "following" && !req.userId) {
    return res.status(401).json({ error: "Sign in to see people you follow" });
  }

  // District lists stay scoped. Logged-in callers inherit their home district unless
  // they explicitly ask for All areas (`scope=all`) or a membership-checked circle.
  if (!district) {
    if (!req.userId) {
      return res.status(400).json({ error: "district query is required" });
    }
    if (!nationwide && !circleScope) {
      const loc = await query<{ district: string | null }>(
        `SELECT district FROM users WHERE id = $1`,
        [req.userId],
      );
      district = String(loc.rows[0]?.district || "").trim();
      if (!district) {
        return res.status(400).json({ error: "district query is required" });
      }
    }
  }
  const limit = parseFeedLimit(limitRaw, 20);
  const cacheable = feedMode === "latest" && !searchQ && !rankedPath;
  const cacheKey = feedCacheKey({
    district,
    mandal,
    type,
    circleId,
    q,
    cursor,
    limit,
    mode: feedMode,
  });

  const cached = cacheable ? await getCachedFeed(cacheKey) : null;
  if (cached) {
    let posts = req.userId
      ? await overlayViewerFeedState(cached.posts, req.userId)
      : cached.posts;
    if (req.userId) {
      const blocked = new Set(await blockedUserIds(req.userId));
      if (blocked.size) {
        posts = posts.filter((p) => !blocked.has(String((p as { authorId?: string }).authorId || "")));
      }
    }
    if (req.userId && !cursor) {
      const samples = await loadViewerSampleFeedCards(req.userId).catch(() => []);
      if (samples.length) {
        const seen = new Set(posts.map((p) => String(p.id)));
        posts = [
          ...samples.filter(
            (s) => !seen.has(String(s.id)) && feedCardMatchesQuery(s, q),
          ),
          ...posts,
        ];
      }
    }
    res.setHeader("X-Feed-Cache", "HIT");
    res.json({
      posts,
      nextCursor: cached.nextCursor,
      hasMore: cached.hasMore,
    });
    return;
  }

  const cursorKey = rankCursor ? null : decodeFeedCursor(cursor);
  const isFirstPage = !cursor && !rankCursor;
  const mixOffsets = decodeMixOffsets(cursor, Boolean(cursor) && !rankCursor);
  const rankOffset = rankCursor?.offset || 0;
  const asOf = rankCursor?.asOf || new Date().toISOString();
  const followedIds = req.userId ? await followedUserIds(req.userId) : [];
  const followedSet = new Set(followedIds);
  if (feedMode === "following" && !followedIds.length) {
    res.setHeader("X-Feed-Cache", "BYPASS");
    return res.json({ posts: [], nextCursor: null, hasMore: false });
  }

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
    if (!req.userId) {
      return res.status(401).json({ error: "Sign in to view circle posts" });
    }
    if (!(await isCircleMember(req.userId, circleId))) {
      return res.status(403).json({ error: "Join this circle to see updates" });
    }
    params.push(circleId);
    clauses.push(`circle_id = $${params.length}`);
  } else {
    clauses.push(`circle_id IS NULL`);
  }
  if (searchQ) {
    appendTextSearch(clauses, params, searchQ, ["title", "body"]);
  }
  if (feedMode === "following") {
    params.push(followedIds);
    clauses.push(`author_id = ANY($${params.length}::text[])`);
  }

  clauses.push(`COALESCE(hidden, false) = false`);
  appendPublicOnlySampleFilter(clauses);

  if (cursorKey && !rankedPath) {
    params.push(cursorKey.t, cursorKey.i);
    clauses.push(
      `(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::text)`,
    );
  } else if (cursorKey && rankedPath && !rankCursor) {
    params.push(cursorKey.t, cursorKey.i);
    clauses.push(
      `(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::text)`,
    );
  }

  const typeFilter = typeof type === "string" && type ? type : "";
  const includePosts = !typeFilter || !["job", "event", "civic"].includes(typeFilter);
  const postFetchLimit = rankedPath ? RANK_POST_CAP : limit + 1;

  let pageRows: { id: string; created_at: string | Date }[] = [];
  let nextCursor: string | null = null;
  let hasMorePosts = false;
  let rankedWindowFull = false;

  if (includePosts) {
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const pageParams = [...params, postFetchLimit];
    const rows = await query<{ id: string; created_at: string | Date }>(
      `SELECT id, created_at FROM posts ${where}
       ORDER BY created_at DESC, id DESC
       LIMIT $${pageParams.length}`,
      pageParams,
    );
    if (rankedPath) {
      pageRows = rows.rows;
      rankedWindowFull = rows.rows.length >= RANK_POST_CAP;
      hasMorePosts = rankedWindowFull;
    } else {
      pageRows = rows.rows.slice(0, limit);
      hasMorePosts = rows.rows.length > limit;
      nextCursor =
        hasMorePosts && pageRows.length
          ? encodeFeedCursor(
              pageRows[pageRows.length - 1].created_at as string | Date,
              String(pageRows[pageRows.length - 1].id),
            )
          : null;
    }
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

  const mixInLimit = rankedPath ? RANK_MIXIN_CAP : 8;
  const rankedMixIns = rankedPath && (!cursorKey || Boolean(rankCursor));
  const mixinHasMore = { j: false, e: false, c: false, a: false, l: false, v: false };
  const followSql = (column: string, params: unknown[]) => {
    if (feedMode !== "following") return "";
    params.push(followedIds);
    return ` AND ${column} = ANY($${params.length}::text[])`;
  };

  // Mix local Jobs / Events / Civic into the same Way2News-style feed (first page only)
  const wantJobs = !typeFilter || typeFilter === "job";
  const wantEvents = !typeFilter || typeFilter === "event";
  const wantCivic = !typeFilter || typeFilter === "civic";
  const wantAlerts = !typeFilter || typeFilter === "alert";
  const wantClassifieds = !typeFilter || typeFilter === "classified";
  const loc = locationClauses(district, mandal);

  if (wantJobs && !circleId && (rankedMixIns || (!rankedPath && mixOffsets.j < 500))) {
    try {
      const jobParams = [...loc.params];
      let jobWhere = loc.sql
        ? `${loc.sql} AND jobs.status = 'approved' AND COALESCE(jobs.is_sample, false) = false`
        : `WHERE jobs.status = 'approved' AND COALESCE(jobs.is_sample, false) = false`;
      if (typeof q === "string" && q.trim()) {
        jobParams.push(`%${q.trim()}%`);
        jobWhere += ` AND (jobs.title ILIKE $${jobParams.length} OR jobs.company ILIKE $${jobParams.length} OR jobs.description ILIKE $${jobParams.length})`;
      }
      jobWhere += followSql("jobs.posted_by", jobParams);
      const jobOffset = rankedPath ? 0 : mixOffsets.j;
      const jobRows = await query(
        `SELECT * FROM jobs ${jobWhere} ORDER BY created_at DESC LIMIT ${mixInLimit} OFFSET ${jobOffset}`,
        jobParams,
      );
      if (!rankedPath && jobRows.rows.length === mixInLimit) mixinHasMore.j = true;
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
          href: mixInHref("job", job.id),
          salary: job.salary,
        });
      }
    } catch {
      /* jobs.status may be missing on older DBs — skip mix-in */
    }
  }

  if (wantEvents && !circleId && (rankedMixIns || (!rankedPath && mixOffsets.e < 500))) {
    const eventParams = [...loc.params];
    let eventWhere = loc.sql
      ? `${loc.sql} AND COALESCE(is_sample, false) = false AND COALESCE(hidden, false) = false`
      : `WHERE COALESCE(is_sample, false) = false AND COALESCE(hidden, false) = false`;
    if (typeof q === "string" && q.trim()) {
      eventParams.push(`%${q.trim()}%`);
      eventWhere += ` AND (events.title ILIKE $${eventParams.length} OR events.venue ILIKE $${eventParams.length} OR events.description ILIKE $${eventParams.length})`;
    }
    eventWhere += followSql("events.organizer_id", eventParams);
    const eventOffset = rankedPath ? 0 : mixOffsets.e;
    const eventRows = await query(
      `SELECT * FROM events ${eventWhere} ORDER BY created_at DESC LIMIT ${mixInLimit} OFFSET ${eventOffset}`,
      eventParams,
    );
    if (!rankedPath && eventRows.rows.length === mixInLimit) mixinHasMore.e = true;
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
        href: mixInHref("event", event.id),
        venue: event.venue,
        startsAt: event.startsAt,
      });
    }
  }

  if (wantAlerts && !circleId && (rankedMixIns || (!rankedPath && mixOffsets.a < 500))) {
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
      alertClauses.push(`COALESCE(a.is_sample, false) = false`);
      alertClauses.push(`COALESCE(a.hidden, false) = false`);
      if (typeof q === "string" && q.trim()) {
        alertParams.push(`%${q.trim()}%`);
        alertClauses.push(
          `(a.title ILIKE $${alertParams.length} OR a.body ILIKE $${alertParams.length})`,
        );
      }
      if (feedMode === "following") {
        alertParams.push(followedIds);
        alertClauses.push(`a.author_id = ANY($${alertParams.length}::text[])`);
      }
      const alertSql = `WHERE ${alertClauses.join(" AND ")}`;
      const alertOffset = rankedPath ? 0 : mixOffsets.a;
      const alertRows = await query(
        `SELECT a.*, u.name AS author_name, u.verified AS author_verified
         FROM local_alerts a
         LEFT JOIN users u ON u.id = a.author_id
         ${alertSql}
         ORDER BY a.created_at DESC LIMIT ${mixInLimit} OFFSET ${alertOffset}`,
        alertParams,
      );
      if (!rankedPath && alertRows.rows.length === mixInLimit) mixinHasMore.a = true;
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
          createdAt: toIsoTimestamp(row.created_at),
          author: {
            name: row.author_name ? String(row.author_name) : "Local alert",
            verified: Boolean(row.author_verified),
          },
          likeCount: 0,
          commentCount: 0,
          likedByMe: false,
          sourceModule: "alert",
          href: mixInHref("alert", String(row.id)),
          severity: String(row.severity || "info"),
          alertKind: String(row.kind || "general"),
        });
      }
    } catch {
      /* table may be missing until migrate */
    }
  }

  if (wantClassifieds && !circleId && (rankedMixIns || (!rankedPath && mixOffsets.l < 500))) {
    try {
      const cClauses: string[] = [
        `c.status = 'approved'`,
        `COALESCE(c.is_sample, false) = false`,
      ];
      const cParams: unknown[] = [];
      if (typeof district === "string" && district) {
        cParams.push(district);
        cClauses.push(`LOWER(c.district) = LOWER($${cParams.length})`);
      }
      if (typeof mandal === "string" && mandal) {
        cParams.push(mandal);
        cClauses.push(`LOWER(c.mandal) = LOWER($${cParams.length})`);
      }
      if (typeof q === "string" && q.trim()) {
        cParams.push(`%${q.trim()}%`);
        cClauses.push(
          `(c.title ILIKE $${cParams.length} OR c.description ILIKE $${cParams.length})`,
        );
      }
      if (feedMode === "following") {
        cParams.push(followedIds);
        cClauses.push(`c.posted_by = ANY($${cParams.length}::text[])`);
      }
      const classifiedOffset = rankedPath ? 0 : mixOffsets.l;
      const cRows = await query(
        `SELECT c.*, u.name AS poster_name, u.verified AS poster_verified
         FROM classifieds c
         LEFT JOIN users u ON u.id = c.posted_by
         WHERE ${cClauses.join(" AND ")}
         ORDER BY c.created_at DESC LIMIT ${mixInLimit} OFFSET ${classifiedOffset}`,
        cParams,
      );
      if (!rankedPath && cRows.rows.length === mixInLimit) mixinHasMore.l = true;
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
          createdAt: toIsoTimestamp(row.created_at),
          author: {
            name: row.poster_name ? String(row.poster_name) : "Classified",
            verified: Boolean(row.poster_verified),
          },
          likeCount: 0,
          commentCount: 0,
          likedByMe: false,
          sourceModule: "classified",
          href: mixInHref("classified", String(row.id)),
          salary: row.price ? String(row.price) : undefined,
        });
      }
    } catch {
      /* table may be missing until migrate */
    }
  }

  if (wantCivic && !circleId && (rankedMixIns || (!rankedPath && mixOffsets.c < 500))) {
    const civicParams = [...loc.params];
    let civicWhere = loc.sql
      ? `${loc.sql} AND COALESCE(is_sample, false) = false`
      : `WHERE COALESCE(is_sample, false) = false`;
    if (typeof q === "string" && q.trim()) {
      civicParams.push(`%${q.trim()}%`);
      civicWhere += ` AND (civic_reports.title ILIKE $${civicParams.length} OR civic_reports.category ILIKE $${civicParams.length} OR civic_reports.description ILIKE $${civicParams.length})`;
    }
    civicWhere += followSql("civic_reports.user_id", civicParams);
    const civicOffset = rankedPath ? 0 : mixOffsets.c;
    const civicRows = await query(
      `SELECT * FROM civic_reports ${civicWhere} ORDER BY created_at DESC LIMIT ${mixInLimit} OFFSET ${civicOffset}`,
      civicParams,
    );
    if (!rankedPath && civicRows.rows.length === mixInLimit) mixinHasMore.c = true;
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
        href: mixInHref("civic", report.id),
        civicStatus: report.status,
        category: report.category,
      });
    }
  }

  // Approved / live press meets & broadcasts (merged with local feed)
  if (
    (rankedMixIns || (!rankedPath && mixOffsets.v < 500)) &&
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
      if (feedMode === "following") {
        liveParams.push(followedIds);
        liveClauses.push(`s.host_id = ANY($${liveParams.length}::text[])`);
      }
      const liveOffset = rankedPath ? 0 : mixOffsets.v;
      const liveRows = await query(
        `SELECT s.*, u.name AS host_name
         FROM live_sessions s
         LEFT JOIN users u ON u.id = s.host_id
         WHERE ${liveClauses.join(" AND ")}
         ORDER BY CASE WHEN s.status = 'live' THEN 0 ELSE 1 END, s.scheduled_at ASC
         LIMIT ${mixInLimit} OFFSET ${liveOffset}`,
        liveParams,
      );
      if (!rankedPath && liveRows.rows.length === mixInLimit) mixinHasMore.v = true;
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

  if (req.userId) {
    const blocked = new Set(await blockedUserIds(req.userId));
    if (blocked.size) {
      for (let i = posts.length - 1; i >= 0; i -= 1) {
        if (blocked.has(String(posts[i].authorId || ""))) posts.splice(i, 1);
      }
    }
  }

  let pagePosts = posts;
  if (rankedPath) {
    let village = "";
    let viewerMandal = typeof mandal === "string" ? mandal : "";
    if (req.userId) {
      const locRow = await query<{ village: string | null; mandal: string | null }>(
        `SELECT village, mandal FROM users WHERE id = $1`,
        [req.userId],
      );
      village = String(locRow.rows[0]?.village || "");
      if (!viewerMandal) viewerMandal = String(locRow.rows[0]?.mandal || "");
    }
    const realIds = posts
      .map((p) => String(p.id || ""))
      .filter((id) => id && !id.includes(":"));
    const viewed = req.userId ? await viewedPostIds(req.userId, realIds) : new Set<string>();
    const liked = new Set<string>();
    if (req.userId && realIds.length) {
      const likeRows = await query<{ post_id: string }>(
        `SELECT post_id FROM post_likes WHERE user_id = $1 AND post_id = ANY($2::text[])`,
        [req.userId, realIds],
      );
      for (const row of likeRows.rows) liked.add(String(row.post_id));
    }
    const ctx: RankContext = {
      asOfMs: Date.parse(asOf) || Date.now(),
      village,
      mandal: viewerMandal,
      followed: followedSet,
      viewed,
      liked,
      viewerId: req.userId,
      q: searchQ,
    };
    const ranked = [...posts].sort((a, b) => compareRanked(a, b, ctx));
    pagePosts = ranked.slice(rankOffset, rankOffset + limit);
    const moreInWindow = rankOffset + limit < ranked.length;
    if (moreInWindow) {
      nextCursor = encodeOpaqueCursor({ k: "fy", a: asOf, o: rankOffset + limit });
    } else if (rankedWindowFull && pageRows.length) {
      const oldest = pageRows[pageRows.length - 1];
      nextCursor = encodeFeedCursor(
        oldest.created_at as string | Date,
        String(oldest.id),
      );
    } else {
      nextCursor = null;
    }
  } else {
    posts.sort(
      (a, b) =>
        +new Date(String(b.createdAt || 0)) - +new Date(String(a.createdAt || 0)),
    );
    pagePosts = posts;
    const nextOffsets: MixOffsets = {
      j: mixOffsets.j + (mixinHasMore.j ? mixInLimit : 0),
      e: mixOffsets.e + (mixinHasMore.e ? mixInLimit : 0),
      c: mixOffsets.c + (mixinHasMore.c ? mixInLimit : 0),
      a: mixOffsets.a + (mixinHasMore.a ? mixInLimit : 0),
      l: mixOffsets.l + (mixinHasMore.l ? mixInLimit : 0),
      v: mixOffsets.v + (mixinHasMore.v ? mixInLimit : 0),
    };
    if (!mixinHasMore.j) nextOffsets.j = 500;
    if (!mixinHasMore.e) nextOffsets.e = 500;
    if (!mixinHasMore.c) nextOffsets.c = 500;
    if (!mixinHasMore.a) nextOffsets.a = 500;
    if (!mixinHasMore.l) nextOffsets.l = 500;
    if (!mixinHasMore.v) nextOffsets.v = 500;
    const mixinMore = Object.values(mixinHasMore).some(Boolean);
    const lastPost = pageRows[pageRows.length - 1];
    const lastCard = pagePosts[pagePosts.length - 1];
    const cursorAt =
      lastPost?.created_at ||
      (lastCard?.createdAt as string | Date | undefined) ||
      new Date();
    const cursorId = lastPost
      ? String(lastPost.id)
      : lastCard
        ? String(lastCard.id || "mix")
        : "mix";
    if ((hasMorePosts || mixinMore) && (lastPost || lastCard || mixinMore)) {
      nextCursor = encodeLatestCursor(cursorAt, cursorId, nextOffsets);
    } else {
      nextCursor = null;
    }
  }

  const publicPayload = {
    posts: toPublicFeedPosts(pagePosts),
    nextCursor,
    hasMore: Boolean(nextCursor),
  };
  if (cacheable) await setCachedFeed(cacheKey, publicPayload);

  let outPosts = req.userId
    ? await overlayViewerFeedState(publicPayload.posts, req.userId)
    : publicPayload.posts;
  if (req.userId) {
    const blocked = new Set(await blockedUserIds(req.userId));
    if (blocked.size) {
      outPosts = outPosts.filter(
        (p) => !blocked.has(String((p as { authorId?: string }).authorId || "")),
      );
    }
  }

  if (req.userId && isFirstPage) {
    const samples = await loadViewerSampleFeedCards(req.userId).catch(() => []);
    if (samples.length) {
      const seen = new Set(outPosts.map((p) => String(p.id)));
      outPosts = [
        ...samples.filter(
          (s) => !seen.has(String(s.id)) && feedCardMatchesQuery(s, q),
        ),
        ...outPosts,
      ];
    }
  }

  res.setHeader("X-Feed-Cache", cacheable ? "MISS" : "BYPASS");
  res.json({
    posts: outPosts,
    nextCursor: publicPayload.nextCursor,
    hasMore: publicPayload.hasMore,
    mode: feedMode,
  });
});

/** Full post detail — likes + comments arrays (feed list returns counts only). */
router.get("/:id", optionalAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id || "");
  if (!postId || postId.includes(":")) {
    return res.status(404).json({ error: "Post not found" });
  }
  const row = await query(
    `SELECT id, hidden, is_sample, author_id, circle_id FROM posts WHERE id = $1`,
    [postId],
  );
  if (!row.rowCount || Boolean(row.rows[0].hidden)) {
    return res.status(404).json({ error: "Post not found" });
  }
  if (
    Boolean(row.rows[0].is_sample) &&
    String(row.rows[0].author_id) !== String(req.userId || "")
  ) {
    return res.status(404).json({ error: "Post not found" });
  }
  const circleId = row.rows[0].circle_id ? String(row.rows[0].circle_id) : "";
  if (circleId && !(await isCircleMember(req.userId, circleId))) {
    return res.status(404).json({ error: "Post not found" });
  }
  if (
    req.userId &&
    (await isBlockedEitherWay(String(req.userId), String(row.rows[0].author_id)))
  ) {
    return res.status(404).json({ error: "Post not found" });
  }
  const post = await enrichPost(postId, req.userId);
  if (!post) return res.status(404).json({ error: "Post not found" });
  res.json({ post: { ...post, sourceModule: "post" } });
});

const mediaPath = z.preprocess(
  (value) => (typeof value === "string" ? canonicalizeUploadRef(value) : value),
  z.string().url().or(z.string().regex(/^\/uploads\/[A-Za-z0-9._-]+$/)),
);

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

const POSTING_ROLES = new Set(["citizen", "reporter", "admin", "super_admin", "politician"]);
const INSTANT_LIVE_ROLES = new Set(["reporter", "admin", "super_admin"]);

router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  if (!userRes.rowCount) return res.status(404).json({ error: "User not found" });
  const user = userRes.rows[0];
  const role = String(user.role || "citizen");
  if (!POSTING_ROLES.has(role)) {
    return res.status(403).json({
      error: "Sign in with a local account to publish to the feed.",
    });
  }

  if (parsed.data.circleId) {
    const circle = await query(`SELECT id FROM circles WHERE id = $1`, [parsed.data.circleId]);
    if (!circle.rowCount) return res.status(404).json({ error: "Circle not found" });
    if (!(await isCircleMember(req.userId, parsed.data.circleId))) {
      return res.status(403).json({ error: "Join this circle before posting" });
    }
  }

  const postType = parsed.data.type;
  if (role === "politician" && (postType === "live" || postType === "press_meet")) {
    return res.status(403).json({
      error:
        "Politicians must schedule Live / Press meet at least 5 minutes ahead and get admin approval first.",
    });
  }
  if ((postType === "live" || postType === "press_meet") && !INSTANT_LIVE_ROLES.has(role)) {
    return res.status(403).json({
      error: "Only reporters and admins can go live from the feed.",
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
  const verifiedLocal = shouldMarkVerifiedLocal(user);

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
  void recalculateTrustScore(String(user.id)).catch(() => undefined);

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
  mediaUrl: mediaPath,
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

  if (!(await canAccessPost(req.userId, postId))) {
    return res.status(404).json({ error: "Post not found" });
  }

  const result = await togglePostLike(postId, String(req.userId), location);
  if (!result) return res.status(404).json({ error: "Post not found" });

  // Do not invalidate feed cache — counters are overlaid via sockets / next TTL.
  emitPostLiked({
    postId,
    userId: String(req.userId),
    liked: result.liked,
    likeCount: result.likeCount,
    recentAppreciations: result.recentAppreciations,
  });
  void recalculateAuthorTrust(postId).catch(() => undefined);
  res.json({
    likedByMe: result.liked,
    likeCount: result.likeCount,
    likedFrom: result.likedFrom,
    recentAppreciations: result.recentAppreciations,
  });
});

/** Cheap view write — does not touch feed cache or re-enrich the post. */
router.post("/:id/view", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  if (postId.includes(":")) {
    return res.status(400).json({ error: "Views only apply to feed posts" });
  }
  if (!(await canAccessPost(req.userId, postId))) {
    return res.status(404).json({ error: "Post not found" });
  }
  const result = await recordPostView(postId, String(req.userId));
  if (!result) return res.status(404).json({ error: "Post not found" });
  res.json({
    ok: true,
    counted: result.counted,
    viewCount: result.viewCount,
  });
});

router.post("/:id/comments", requireAuth, async (req: AuthRequest, res) => {
  const body = String(req.body.body || "").trim();
  if (body.length < 1) return res.status(400).json({ error: "Comment required" });

  const postId = String(req.params.id);
  if (!(await canAccessPost(req.userId, postId))) {
    return res.status(404).json({ error: "Post not found" });
  }

  const id = nanoid();
  const commentCount = await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO post_comments (id, post_id, author_id, body) VALUES ($1,$2,$3,$4)`,
      [id, postId, req.userId, body],
    );
    const countRes = await client.query<{ comment_count: number }>(
      `UPDATE posts
       SET comment_count = (SELECT COUNT(*)::int FROM post_comments WHERE post_id = $1)
       WHERE id = $1
       RETURNING comment_count`,
      [postId],
    );
    return Number(countRes.rows[0]?.comment_count || 0);
  });

  const author = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  const comment = {
    id,
    authorId: req.userId,
    body,
    createdAt: new Date().toISOString(),
    author: author.rowCount ? publicUserFromRow(author.rows[0]) : null,
  };
  emitPostCommented({ postId, comment, commentCount });
  res.status(201).json({ comment, commentCount });
});

router.post("/:id/report", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const location = actionLocationSchema.parse(req.body.location);
  const reason = String(req.body.reason || "").trim();
  if (reason.length < 3) {
    return res.status(400).json({ error: "Choose a reason for this report" });
  }

  if (!(await canAccessPost(req.userId, postId))) {
    return res.status(404).json({ error: "Post not found" });
  }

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
  void recalculateAuthorTrust(postId).catch(() => undefined);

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
