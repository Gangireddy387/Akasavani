import { query } from "../database/postgres.js";
import { isCircleMember } from "../circles/membership.js";

const LIVE_TYPES = new Set(["live", "press_meet"]);

/** True when this user may watch or signal an on-air live / press-meet post. */
export async function canAccessLivePost(
  userId: string,
  postId: string,
): Promise<boolean> {
  const id = String(postId || "").trim();
  const uid = String(userId || "").trim();
  if (!id || !uid) return false;

  const res = await query<{
    type: string;
    live_ended: boolean | null;
    hidden: boolean | null;
    circle_id: string | null;
  }>(
    `SELECT type, live_ended, hidden, circle_id FROM posts WHERE id = $1`,
    [id],
  );
  if (!res.rowCount) return false;

  const row = res.rows[0];
  if (!LIVE_TYPES.has(String(row.type || ""))) return false;
  if (row.live_ended || row.hidden) return false;
  const circleId = row.circle_id ? String(row.circle_id) : "";
  if (!circleId) return true;
  return isCircleMember(uid, circleId);
}

/** True when this user may publish as host of an on-air live / press-meet post. */
export async function canHostLivePost(
  userId: string,
  postId: string,
): Promise<boolean> {
  const id = String(postId || "").trim();
  const uid = String(userId || "").trim();
  if (!id || !uid) return false;

  const res = await query<{
    author_id: string;
    type: string;
    live_ended: boolean | null;
  }>(
    `SELECT author_id, type, live_ended FROM posts WHERE id = $1`,
    [id],
  );
  if (!res.rowCount) return false;

  const row = res.rows[0];
  if (String(row.author_id) !== uid) return false;
  if (!LIVE_TYPES.has(String(row.type || ""))) return false;
  if (row.live_ended) return false;
  return true;
}
