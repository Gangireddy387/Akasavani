import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("auth recovery and phone OTP", () => {
  it("rejects short register passwords", async () => {
    const res = await request(app).post("/api/auth/register").send({
      name: "Short Pass",
      email: `short-${Date.now()}@akasavani.test`,
      password: "123456",
      state: "Andhra Pradesh",
      district: "YSR Kadapa",
    });
    expect(res.status).toBe(400);
  });

  it("resets a password with an email code and revokes old login", async () => {
    const session = await registerTestUser(app);
    const email = String(session.user.email);
    const code = "246810";
    const codeHash = await bcrypt.hash(code, 8);
    await query(
      `INSERT INTO email_otps (email, code_hash, purpose, attempts, expires_at, created_at)
       VALUES ($1,$2,'reset',0,NOW() + interval '10 minutes',NOW())
       ON CONFLICT (email) DO UPDATE
         SET code_hash = EXCLUDED.code_hash,
             purpose = 'reset',
             attempts = 0,
             expires_at = EXCLUDED.expires_at`,
      [email, codeHash],
    );

    const reset = await request(app).post("/api/auth/password/reset").send({
      email,
      code,
      password: "newpass12",
    });
    expect(reset.status).toBe(200);

    const oldLogin = await request(app).post("/api/auth/login").send({
      email,
      password: "testpass123",
    });
    expect(oldLogin.status).toBe(401);

    const nextLogin = await request(app).post("/api/auth/login").send({
      email,
      password: "newpass12",
    });
    expect(nextLogin.status).toBe(200);
  });

  it("signs in with a phone code for a registered mobile", async () => {
    const session = await registerTestUser(app);
    const phone = `9${String(Date.now()).slice(-9)}`;
    await query(`UPDATE users SET phone = $2 WHERE id = $1`, [session.user.id, phone]);

    const code = "135790";
    const codeHash = await bcrypt.hash(code, 8);
    await query(
      `INSERT INTO phone_otps (phone, code_hash, purpose, attempts, expires_at, created_at)
       VALUES ($1,$2,'login',0,NOW() + interval '10 minutes',NOW())
       ON CONFLICT (phone) DO UPDATE
         SET code_hash = EXCLUDED.code_hash,
             purpose = 'login',
             attempts = 0,
             expires_at = EXCLUDED.expires_at`,
      [phone, codeHash],
    );

    const verified = await request(app).post("/api/auth/phone-otp/verify").send({
      phone,
      code,
    });
    expect(verified.status).toBe(200);
    expect(verified.body.user?.id).toBe(session.user.id);
    expect(verified.body.user?.verified).toBe(false);
  });

  it("does not mark an account verified after email OTP login", async () => {
    const session = await registerTestUser(app);
    const email = String(session.user.email);
    const code = "864209";
    const codeHash = await bcrypt.hash(code, 8);
    await query(
      `INSERT INTO email_otps (email, code_hash, purpose, attempts, expires_at, created_at)
       VALUES ($1,$2,'login',0,NOW() + interval '10 minutes',NOW())
       ON CONFLICT (email) DO UPDATE
         SET code_hash = EXCLUDED.code_hash,
             purpose = 'login',
             attempts = 0,
             expires_at = EXCLUDED.expires_at`,
      [email, codeHash],
    );

    const login = await request(app).post("/api/auth/otp/verify").send({
      email,
      code,
      purpose: "login",
    });
    expect(login.status).toBe(200);
    expect(login.body.user?.verified).toBe(false);
  });
});
