import { pool, query } from "../../shared/database/postgres.js";
import { cacheSetNx } from "../../shared/cache/redis.js";

export type ActionLocation = {
  lat?: number | null;
  lng?: number | null;
  label?: string | null;
};

type LikeResult = {
  liked: boolean;
  likeCount: number;
  likedFrom: {
    label: string;
    lat: number | null;
    lng: number | null;
    createdAt: string;
  } | null;
  recentAppreciations: {
    label: string;
    lat: number | null;
    lng: number | null;
    userName?: string;
    createdAt?: string;
  }[];
};

/** In-process view dedupe when Redis is offline (per process, short TTL). */
const localViewSeen = new Map<string, number>();
const VIEW_DEDUPE_SEC = 60 * 60 * 12;

function pruneLocalViews(now: number) {
  if (localViewSeen.size < 2_000) return;
  for (const [k, exp] of localViewSeen) {
    if (exp <= now) localViewSeen.delete(k);
  }
}

/**
 * Toggle like without re-enriching the post or busting feed cache.
 * Counters live on `posts.like_count` so feed list reads stay cheap.
 */
export async function togglePostLike(
  postId: string,
  userId: string,
  location?: ActionLocation | null,
): Promise<LikeResult | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const exists = await client.query(`SELECT id FROM posts WHERE id = $1 FOR UPDATE`, [
      postId,
    ]);
    if (!exists.rowCount) {
      await client.query("ROLLBACK");
      return null;
    }

    const liked = await client.query(
      `SELECT 1 FROM post_likes WHERE post_id = $1 AND user_id = $2`,
      [postId, userId],
    );

    let nowLiked = false;
    let likedFrom: LikeResult["likedFrom"] = null;

    if (liked.rowCount) {
      await client.query(`DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2`, [
        postId,
        userId,
      ]);
      await client.query(
        `UPDATE posts SET like_count = GREATEST(0, like_count - 1) WHERE id = $1`,
        [postId],
      );
      nowLiked = false;
    } else {
      await client.query(
        `INSERT INTO post_likes (post_id, user_id, lat, lng, location_label, created_at)
         VALUES ($1,$2,$3,$4,$5,NOW())
         ON CONFLICT (post_id, user_id) DO NOTHING`,
        [
          postId,
          userId,
          location?.lat ?? null,
          location?.lng ?? null,
          location?.label || null,
        ],
      );
      await client.query(`UPDATE posts SET like_count = like_count + 1 WHERE id = $1`, [
        postId,
      ]);
      nowLiked = true;
      if (location?.label) {
        likedFrom = {
          label: String(location.label),
          lat: location.lat != null ? Number(location.lat) : null,
          lng: location.lng != null ? Number(location.lng) : null,
          createdAt: new Date().toISOString(),
        };
      }
    }

    const countRes = await client.query<{ like_count: number }>(
      `SELECT like_count FROM posts WHERE id = $1`,
      [postId],
    );
    await client.query("COMMIT");

    const recent = await query<{
      location_label: string;
      lat: number | null;
      lng: number | null;
      name: string;
      created_at: string;
    }>(
      `SELECT pl.location_label, pl.lat, pl.lng, pl.created_at, u.name
       FROM post_likes pl
       JOIN users u ON u.id = pl.user_id
       WHERE pl.post_id = $1
         AND pl.location_label IS NOT NULL
         AND BTRIM(pl.location_label) <> ''
       ORDER BY pl.created_at DESC NULLS LAST
       LIMIT 3`,
      [postId],
    );

    return {
      liked: nowLiked,
      likeCount: Number(countRes.rows[0]?.like_count || 0),
      likedFrom,
      recentAppreciations: recent.rows.map((l) => ({
        label: String(l.location_label),
        lat: l.lat != null ? Number(l.lat) : null,
        lng: l.lng != null ? Number(l.lng) : null,
        userName: String(l.name || ""),
        createdAt: l.created_at
          ? new Date(String(l.created_at)).toISOString()
          : undefined,
      })),
    };
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    client.release();
  }
}

/** Fire-and-forget friendly view bump — deduped per user/post for 12h. */
export async function recordPostView(
  postId: string,
  userId: string,
): Promise<{ counted: boolean; viewCount: number } | null> {
  const exists = await query(`SELECT view_count FROM posts WHERE id = $1`, [postId]);
  if (!exists.rowCount) return null;

  const dedupeKey = `view:${postId}:${userId}`;
  const now = Date.now();
  let shouldCount = false;

  const redisWon = await cacheSetNx(dedupeKey, VIEW_DEDUPE_SEC);
  if (redisWon === true) {
    shouldCount = true;
  } else if (redisWon === null) {
    pruneLocalViews(now);
    const exp = localViewSeen.get(dedupeKey) || 0;
    if (exp <= now) {
      localViewSeen.set(dedupeKey, now + VIEW_DEDUPE_SEC * 1000);
      shouldCount = true;
    }
  }

  if (!shouldCount) {
    return {
      counted: false,
      viewCount: Number(exists.rows[0].view_count || 0),
    };
  }

  const updated = await query<{ view_count: number }>(
    `UPDATE posts SET view_count = view_count + 1 WHERE id = $1 RETURNING view_count`,
    [postId],
  );
  return {
    counted: true,
    viewCount: Number(updated.rows[0]?.view_count || 0),
  };
}

export async function bumpCommentCount(postId: string): Promise<number> {
  const res = await query<{ comment_count: number }>(
    `UPDATE posts SET comment_count = comment_count + 1 WHERE id = $1 RETURNING comment_count`,
    [postId],
  );
  return Number(res.rows[0]?.comment_count || 0);
}
