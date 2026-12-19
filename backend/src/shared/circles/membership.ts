import { query } from "../database/postgres.js";

export async function isCircleMember(userId: string | undefined | null, circleId: string) {
  if (!userId || !circleId) return false;
  const row = await query(
    `SELECT 1 FROM user_circles WHERE user_id = $1 AND circle_id = $2`,
    [userId, circleId],
  );
  return Boolean(row.rowCount);
}

export async function canAccessPost(userId: string | undefined | null, postId: string) {
  const row = await query(`SELECT id, circle_id FROM posts WHERE id = $1`, [postId]);
  if (!row.rowCount) return false;
  const circleId = row.rows[0].circle_id ? String(row.rows[0].circle_id) : "";
  if (!circleId) return true;
  return isCircleMember(userId, circleId);
}
