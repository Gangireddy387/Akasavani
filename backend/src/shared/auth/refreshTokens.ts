import { query } from "../database/postgres.js";

export async function persistRefreshToken(opts: {
  jti: string;
  userId: string;
  expiresAt: Date;
}): Promise<void> {
  await query(
    `INSERT INTO refresh_tokens (id, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [opts.jti, opts.userId, opts.expiresAt.toISOString()],
  );
}

export async function findValidRefreshToken(jti: string): Promise<{
  id: string;
  userId: string;
  expiresAt: Date;
} | null> {
  const res = await query<{
    id: string;
    user_id: string;
    expires_at: Date;
  }>(
    `SELECT id, user_id, expires_at
     FROM refresh_tokens
     WHERE id = $1
       AND revoked_at IS NULL
       AND expires_at > NOW()`,
    [jti],
  );
  if (!res.rowCount) return null;
  const row = res.rows[0];
  return {
    id: String(row.id),
    userId: String(row.user_id),
    expiresAt: new Date(row.expires_at),
  };
}

/** A rotated token stays redeemable this long, so a lost refresh response or a reload mid-refresh does not sign the user out. */
export const REFRESH_ROTATION_GRACE_SEC = 30;

export async function markRefreshTokenRotated(jti: string): Promise<void> {
  await query(
    `UPDATE refresh_tokens SET revoked_at = NOW(), rotated_at = NOW()
     WHERE id = $1 AND revoked_at IS NULL`,
    [jti],
  );
}

export async function findRotatedInGrace(jti: string): Promise<{ userId: string } | null> {
  const res = await query<{ user_id: string }>(
    `SELECT user_id FROM refresh_tokens
     WHERE id = $1
       AND rotated_at IS NOT NULL
       AND rotated_at > NOW() - make_interval(secs => $2)
       AND expires_at > NOW()`,
    [jti, REFRESH_ROTATION_GRACE_SEC],
  );
  return res.rowCount ? { userId: String(res.rows[0].user_id) } : null;
}

export async function revokeRefreshTokenJti(jti: string): Promise<void> {
  await query(
    `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, NOW()), rotated_at = NULL
     WHERE id = $1`,
    [jti],
  );
}

export async function revokeAllRefreshTokensForUser(userId: string): Promise<void> {
  await query(
    `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, NOW()), rotated_at = NULL
     WHERE user_id = $1 AND (revoked_at IS NULL OR rotated_at IS NOT NULL)`,
    [userId],
  );
}