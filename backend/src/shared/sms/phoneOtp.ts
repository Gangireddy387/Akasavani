import { randomInt } from "crypto";
import bcrypt from "bcryptjs";
import { env } from "../../config/env.js";
import { query } from "../database/postgres.js";
import { normalizeIndianPhone } from "../auth/phone.js";
import { sendSmsOtp } from "./sms.js";

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function generateCode() {
  return String(randomInt(100000, 1000000));
}

export async function issuePhoneOtp(phoneRaw: string, purpose: "login") {
  const phone = normalizeIndianPhone(phoneRaw);
  if (!phone) {
    throw new Error("Enter a valid 10-digit Indian mobile number");
  }

  const code = generateCode();
  const codeHash = await bcrypt.hash(code, 8);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await query(
    `INSERT INTO phone_otps (phone, code_hash, purpose, attempts, expires_at, created_at)
     VALUES ($1, $2, $3, 0, $4, NOW())
     ON CONFLICT (phone) DO UPDATE
       SET code_hash = EXCLUDED.code_hash,
           purpose = EXCLUDED.purpose,
           attempts = 0,
           expires_at = EXCLUDED.expires_at,
           created_at = NOW()`,
    [phone, codeHash, purpose, expiresAt.toISOString()],
  );

  const sent = await sendSmsOtp(phone, code);
  if (!sent.delivered) {
    if (env.isProd) {
      throw new Error("Could not deliver phone code");
    }
    console.info(`[otp] ${purpose} phone code for ${phone}: ${code}`);
  }

  return { phone, delivered: sent.delivered, expiresInSec: OTP_TTL_MS / 1000 };
}

export async function verifyPhoneOtp(phoneRaw: string, codeRaw: string, purpose: "login" = "login") {
  const phone = normalizeIndianPhone(phoneRaw);
  const code = String(codeRaw || "").trim();
  if (!phone) {
    return { ok: false as const, error: "Enter a valid 10-digit Indian mobile number" };
  }
  if (!/^\d{6}$/.test(code)) {
    return { ok: false as const, error: "Enter the 6-digit code from your phone" };
  }

  const found = await query(`SELECT * FROM phone_otps WHERE phone = $1`, [phone]);
  if (!found.rowCount) {
    return { ok: false as const, error: "No code found. Request a new one." };
  }

  const row = found.rows[0];
  if (String(row.purpose) !== purpose) {
    return { ok: false as const, error: "Code does not match this action. Request a new one." };
  }

  if (Number(row.attempts) >= MAX_ATTEMPTS) {
    await query(`DELETE FROM phone_otps WHERE phone = $1`, [phone]);
    return { ok: false as const, error: "Too many attempts. Request a new code." };
  }

  if (new Date(String(row.expires_at)).getTime() < Date.now()) {
    await query(`DELETE FROM phone_otps WHERE phone = $1`, [phone]);
    return { ok: false as const, error: "Code expired. Request a new one." };
  }

  const match = await bcrypt.compare(code, String(row.code_hash));
  if (!match) {
    await query(`UPDATE phone_otps SET attempts = attempts + 1 WHERE phone = $1`, [phone]);
    return { ok: false as const, error: "Invalid code" };
  }

  await query(`DELETE FROM phone_otps WHERE phone = $1`, [phone]);
  return { ok: true as const, phone };
}
