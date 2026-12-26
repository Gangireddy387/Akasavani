import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

async function seedRegisterOtp(email: string, code: string) {
  const codeHash = await bcrypt.hash(code, 8);
  await query(
    `INSERT INTO email_otps (email, code_hash, purpose, attempts, expires_at, created_at)
     VALUES ($1,$2,'register',0,NOW() + interval '10 minutes',NOW())
     ON CONFLICT (email) DO UPDATE
       SET code_hash = EXCLUDED.code_hash,
           purpose = 'register',
           attempts = 0,
           expires_at = EXCLUDED.expires_at`,
    [email, codeHash],
  );
}

describe.skipIf(!dbUp)("register email proof", () => {
  it("rejects register without a matching email code", async () => {
    const email = `reg-otp-${Date.now()}@akasavani.test`;
    const body = {
      name: "Otp Register",
      email,
      password: "testpass123",
      state: "Andhra Pradesh",
      district: "YSR Kadapa",
      mandal: "Kadapa",
      village: "Test Village",
      language: "en",
    };

    const missing = await request(app).post("/api/auth/register").send(body);
    expect(missing.status).toBe(400);

    await seedRegisterOtp(email, "135790");
    const wrong = await request(app)
      .post("/api/auth/register")
      .send({ ...body, code: "000000" });
    expect(wrong.status).toBe(401);

    await seedRegisterOtp(email, "135790");
    const checked = await request(app)
      .post("/api/auth/otp/check")
      .send({ email, code: "135790", purpose: "register" });
    expect(checked.status).toBe(200);
    expect(checked.body.ok).toBe(true);

    const ok = await request(app)
      .post("/api/auth/register")
      .send({ ...body, code: "135790" });
    expect(ok.status).toBe(201);
    expect(ok.body.user?.email).toBe(email);
    expect(ok.body.user?.accountStatus).toBe("pending");

    await query(`DELETE FROM users WHERE lower(email) = $1`, [email]);
  });
});
