import { nanoid } from "nanoid";
import { query } from "../database/postgres.js";
import { issueEmailOtp } from "../mail/otp.js";

const ADMIN_ROLES = new Set(["admin", "super_admin"]);
const MFA_TTL_MS = 10 * 60 * 1000;

export function isAdminRole(role: unknown) {
  return ADMIN_ROLES.has(String(role || ""));
}

export async function beginAdminMfa(userId: string, email: string) {
  await query(`DELETE FROM admin_mfa_challenges WHERE user_id = $1 OR expires_at < NOW()`, [
    userId,
  ]);
  const challengeId = nanoid();
  const expiresAt = new Date(Date.now() + MFA_TTL_MS);
  await query(
    `INSERT INTO admin_mfa_challenges (id, user_id, expires_at) VALUES ($1,$2,$3)`,
    [challengeId, userId, expiresAt.toISOString()],
  );
  const otp = await issueEmailOtp(email, "login");
  return {
    mfaRequired: true as const,
    challengeId,
    email: otp.email,
    delivered: otp.delivered,
    expiresInSec: otp.expiresInSec,
    message: otp.delivered
      ? "Admin sign-in needs the email code we just sent."
      : "Mail provider unavailable — check the local server console for the code",
  };
}

export async function peekAdminMfaChallenge(challengeId: string) {
  const id = String(challengeId || "").trim();
  if (!id) return null;
  const found = await query<{ user_id: string; expires_at: Date }>(
    `SELECT user_id, expires_at FROM admin_mfa_challenges WHERE id = $1`,
    [id],
  );
  if (!found.rowCount) return null;
  if (new Date(found.rows[0].expires_at).getTime() < Date.now()) {
    await query(`DELETE FROM admin_mfa_challenges WHERE id = $1`, [id]);
    return null;
  }
  return String(found.rows[0].user_id);
}

export async function consumeAdminMfaChallenge(challengeId: string) {
  const id = String(challengeId || "").trim();
  if (!id) return;
  await query(`DELETE FROM admin_mfa_challenges WHERE id = $1`, [id]);
}
