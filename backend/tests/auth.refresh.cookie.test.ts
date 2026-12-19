import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

function refreshCookie(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  return list.find((c) => String(c).startsWith("akasavani_refresh=")) || "";
}

describe.skipIf(!dbUp)("auth refresh cookie", () => {
  it("sets an HttpOnly refresh cookie and rotates it with the refresh header", async () => {
    const email = `cookie-${Date.now()}@akasavani.test`;
    const code = "864209";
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
    const register = await request(app).post("/api/auth/register").send({
      name: "Cookie User",
      email,
      password: "testpass123",
      state: "Andhra Pradesh",
      district: "YSR Kadapa",
      mandal: "Kadapa",
      village: "Test Village",
      language: "en",
      code,
    });
    expect(register.status).toBe(201);
    const cookie = refreshCookie(register);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/akasavani_refresh=/);

    const denied = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookie.split(";")[0])
      .send({});
    expect(denied.status).toBe(403);

    const rotated = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookie.split(";")[0])
      .set("X-Akasavani-Refresh", "1")
      .send({});
    expect(rotated.status).toBe(200);
    expect(rotated.body.token).toBeTruthy();
    expect(refreshCookie(rotated)).toMatch(/HttpOnly/i);
  });

  it("still accepts a body refresh token for API clients", async () => {
    const session = await registerTestUser(app);
    const login = await request(app).post("/api/auth/login").send({
      email: String(session.user.email),
      password: "testpass123",
    });
    expect(login.status).toBe(200);
    const refresh = await request(app)
      .post("/api/auth/refresh")
      .send({ refreshToken: login.body.refreshToken });
    expect(refresh.status).toBe(200);
    expect(refresh.body.token).toBeTruthy();
  });
});
