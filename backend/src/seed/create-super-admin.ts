import "dotenv/config";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import { pool, query } from "../shared/database/postgres.js";

/**
 * Bootstrap the first super admin from .env:
 *   SUPER_ADMIN_EMAIL=
 *   SUPER_ADMIN_PASSWORD=
 *   SUPER_ADMIN_NAME=   (optional)
 *   SUPER_ADMIN_STATE=  (optional)
 *   SUPER_ADMIN_DISTRICT= (optional)
 */
async function main() {
  const email = (process.env.SUPER_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD || "";
  const name = (process.env.SUPER_ADMIN_NAME || "Super Admin").trim();
  const state = (process.env.SUPER_ADMIN_STATE || "Andhra Pradesh").trim();
  const district = (process.env.SUPER_ADMIN_DISTRICT || "Guntur").trim();
  const mandal = (process.env.SUPER_ADMIN_MANDAL || "").trim();
  const village = (process.env.SUPER_ADMIN_VILLAGE || "").trim();

  if (!email || !email.includes("@")) {
    throw new Error("Set SUPER_ADMIN_EMAIL in backend/.env");
  }
  if (password.length < 8) {
    throw new Error("Set SUPER_ADMIN_PASSWORD in backend/.env (min 8 characters)");
  }

  const existing = await query(`SELECT id, role FROM users WHERE lower(email) = $1`, [
    email,
  ]);

  const passwordHash = await bcrypt.hash(password, 10);

  if (existing.rowCount) {
    await query(
      `UPDATE users
       SET password_hash = $2,
           role = 'super_admin',
           verified = true,
           onboarding_done = true,
           requested_role = NULL,
           role_status = 'none',
           account_status = 'approved',
           name = COALESCE(NULLIF($3, ''), name)
       WHERE lower(email) = $1`,
      [email, passwordHash, name],
    );
    console.log(`Updated existing user to super_admin: ${email}`);
  } else {
    const id = nanoid();
    await query(
      `INSERT INTO users
        (id, name, email, phone, password_hash, state, district, mandal, village, language, verified, role,
         requested_role, role_status, onboarding_done)
       VALUES ($1,$2,$3,'',$4,$5,$6,$7,$8,'en',true,'super_admin',NULL,'none',true)`,
      [id, name, email, passwordHash, state, district, mandal, village],
    );
    console.log(`Created super_admin: ${email}`);
  }

  console.log("Sign in at /login with that email and password.");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await pool.end().catch(() => undefined);
  process.exit(1);
});
