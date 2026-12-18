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

export async function revokeRefreshTokenJti(jti: string): Promise<void> {
  await query(
    `UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL`,
    [jti],
  );
}

export async function revokeAllRefreshTokensForUser(userId: string): Promise<void> {
  await query(
    `UPDATE refresh_tokens SET revoked_at = NOW()
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId],
  );
}