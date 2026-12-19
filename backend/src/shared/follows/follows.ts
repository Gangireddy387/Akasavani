import { query } from "../database/postgres.js";

export async function followedUserIds(userId: string): Promise<string[]> {
  try {
    const rows = await query<{ followee_id: string }>(
      `SELECT followee_id FROM user_follows WHERE follower_id = $1`,
      [userId],
    );
    return rows.rows.map((r) => String(r.followee_id));
  } catch {
    return [];
  }
}

export async function isFollowing(followerId: string, followeeId: string): Promise<boolean> {
  try {
    const rows = await query(
      `SELECT 1 FROM user_follows WHERE follower_id = $1 AND followee_id = $2 LIMIT 1`,
      [followerId, followeeId],
    );
    return Boolean(rows.rowCount);
  } catch {
    return false;
  }
}

export async function viewedPostIds(userId: string, postIds: string[]): Promise<Set<string>> {
  if (!postIds.length) return new Set();
  try {
    const rows = await query<{ post_id: string }>(
      `SELECT post_id FROM post_views
       WHERE user_id = $1 AND post_id = ANY($2::text[])`,
      [userId, postIds],
    );
    return new Set(rows.rows.map((r) => String(r.post_id)));
  } catch {
    return new Set();
  }
}

export async function recordPostViewed(userId: string, postId: string): Promise<void> {
  try {
    await query(
      `INSERT INTO post_views (post_id, user_id, viewed_at)
       VALUES ($1,$2,NOW())
       ON CONFLICT (post_id, user_id) DO UPDATE SET viewed_at = NOW()`,
      [postId, userId],
    );
  } catch {
    /* table may be missing until migrate */
  }
}
