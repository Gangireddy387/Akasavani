import { query } from "../database/postgres.js";

export async function isUserBanned(userId: string): Promise<boolean> {
  const id = String(userId || "").trim();
  if (!id) return false;
  const res = await query<{ banned: boolean }>(
    `SELECT COALESCE(banned, false) AS banned FROM users WHERE id = $1`,
    [id],
  );
  return Boolean(res.rows[0]?.banned);
}
