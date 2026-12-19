import { query } from "../database/postgres.js";

export async function blockedUserIds(userId: string): Promise<string[]> {
  const rows = await query(
    `SELECT blocked_id AS id FROM user_blocks WHERE blocker_id = $1
     UNION
     SELECT blocker_id AS id FROM user_blocks WHERE blocked_id = $1`,
    [userId],
  );
  return rows.rows.map((r) => String(r.id));
}

export async function isBlockedEitherWay(a: string, b: string): Promise<boolean> {
  const rows = await query(
    `SELECT 1 FROM user_blocks
     WHERE (blocker_id = $1 AND blocked_id = $2)
        OR (blocker_id = $2 AND blocked_id = $1)
     LIMIT 1`,
    [a, b],
  );
  return Boolean(rows.rowCount);
}

export function excludeBlockedAuthors(
  posts: Array<Record<string, unknown>>,
  blocked: Set<string>,
) {
  if (!blocked.size) return posts;
  return posts.filter((p) => !blocked.has(String(p.authorId || p.author_id || "")));
}
