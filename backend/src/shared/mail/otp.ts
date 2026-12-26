import { randomInt } from "crypto";
import bcrypt from "bcryptjs";
import { env } from "../../config/env.js";
import { query } from "../database/postgres.js";
import { sendLoginOtpEmail, sendPasswordResetEmail } from "./sendgrid.js";

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function generateCode() {
  return String(randomInt(100000, 1000000));
}

export async function issueEmailOtp(
  emailRaw: string,
  purpose: "login" | "register" | "reset",
) {
  const email = normalizeEmail(emailRaw);
  const code = generateCode();
  const codeHash = await bcrypt.hash(code, 8);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await query(
    `INSERT INTO email_otps (email, code_hash, purpose, attempts, expires_at, created_at)
     VALUES ($1, $2, $3, 0, $4, NOW())
     ON CONFLICT (email) DO UPDATE
       SET code_hash = EXCLUDED.code_hash,
           purpose = EXCLUDED.purpose,
           attempts = 0,
           expires_at = EXCLUDED.expires_at,
           created_at = NOW()`,
    [email, codeHash, purpose, expiresAt.toISOString()],
  );

  const sent =
    purpose === "reset"
      ? await sendPasswordResetEmail(email, code)
      : await sendLoginOtpEmail(email, code);
  if (!sent.delivered) {
    if (env.isProd) {
      throw new Error("Could not deliver login code");
    }
    // Local-only fallback so development works without SendGrid.
    console.info(`[otp] ${purpose} code for ${email}: ${code}`);
  }

  return { email, delivered: sent.delivered, expiresInSec: OTP_TTL_MS / 1000 };
}

export async function verifyEmailOtp(
  emailRaw: string,
  codeRaw: string,
  purpose?: "login" | "register" | "reset",
  opts?: { consume?: boolean },
) {
  const email = normalizeEmail(emailRaw);
  const code = String(codeRaw || "").trim();
  if (!/^\d{6}$/.test(code)) {
    return { ok: false as const, error: "Enter the 6-digit code from your email" };
  }

  const found = await query(
    `SELECT * FROM email_otps WHERE email = $1`,
    [email],
  );
  if (!found.rowCount) {
    return { ok: false as const, error: "No code found. Request a new one." };
  }

  const row = found.rows[0];
  if (purpose && String(row.purpose) !== purpose) {
    return { ok: false as const, error: "Code does not match this action. Request a new one." };
  }

  if (Number(row.attempts) >= MAX_ATTEMPTS) {
    await query(`DELETE FROM email_otps WHERE email = $1`, [email]);
    return { ok: false as const, error: "Too many attempts. Request a new code." };
  }

  if (new Date(String(row.expires_at)).getTime() < Date.now()) {
    await query(`DELETE FROM email_otps WHERE email = $1`, [email]);
    return { ok: false as const, error: "Code expired. Request a new one." };
  }

  const match = await bcrypt.compare(code, String(row.code_hash));
  if (!match) {
    await query(
      `UPDATE email_otps SET attempts = attempts + 1 WHERE email = $1`,
      [email],
    );
    return { ok: false as const, error: "Invalid code" };
  }

  if (opts?.consume !== false) {
    await query(`DELETE FROM email_otps WHERE email = $1`, [email]);
  }
  return { ok: true as const, email };
}
