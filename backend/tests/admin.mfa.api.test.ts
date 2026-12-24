import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

async function seedLoginOtp(email: string, code: string) {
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
}

describe.skipIf(!dbUp)("admin MFA and role session revoke", () => {
  it("signs an admin in with email and password, without a second code", async () => {
    const admin = await registerTestUser(app);
    await setUserRole(String(admin.user.id), "admin");
    const email = String(admin.user.email);

    const first = await request(app).post("/api/auth/login").send({
      email,
      password: "testpass123",
    });
    expect(first.status).toBe(200);
    expect(first.body.mfaRequired).toBeUndefined();
    expect(first.body.token).toBeTruthy();
    expect(first.body.user?.role).toBe("admin");

    await seedLoginOtp(email, "445566");
    const otpOnly = await request(app).post("/api/auth/otp/verify").send({
      email,
      code: "445566",
      purpose: "login",
    });
    expect(otpOnly.status).toBe(200);
    expect(otpOnly.body.token).toBeTruthy();
  });

  it("revokes refresh tokens when a manager changes a role", async () => {
    const manager = await registerTestUser(app);
    const target = await registerTestUser(app);
    await setUserRole(String(manager.user.id), "super_admin");

    const login = await request(app).post("/api/auth/login").send({
      email: String(target.user.email),
      password: "testpass123",
    });
    expect(login.status).toBe(200);
    const refreshToken = String(login.body.refreshToken || "");
    expect(refreshToken).toBeTruthy();

    const changed = await request(app)
      .patch(`/api/admin/users/${target.user.id}/role`)
      .set(bearer(manager.token))
      .send({ role: "reporter" });
    expect(changed.status).toBe(200);

    const refresh = await request(app).post("/api/auth/refresh").send({ refreshToken });
    expect(refresh.status).toBe(401);
  });
});
