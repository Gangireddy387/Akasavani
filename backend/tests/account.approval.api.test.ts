import bcrypt from "bcryptjs";
import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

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

describe.skipIf(!dbUp)("account approval", () => {
  const emails: string[] = [];
  const userIds: string[] = [];

  afterEach(async () => {
    for (const email of emails.splice(0)) {
      await query(`DELETE FROM users WHERE lower(email) = $1`, [email]);
    }
    for (const id of userIds.splice(0)) {
      await query(`DELETE FROM users WHERE id = $1`, [id]);
    }
  });

  it("holds a new registration until a super admin approves it", async () => {
    const email = `acct-approve-${Date.now()}@akasavani.test`;
    emails.push(email);
    await seedRegisterOtp(email, "246810");
    const registered = await request(app).post("/api/auth/register").send({
      name: "Pending Citizen",
      email,
      password: "testpass123",
      state: "Andhra Pradesh",
      district: "YSR Kadapa",
      mandal: "Kadapa",
      village: "Test Village",
      language: "en",
      code: "246810",
    });
    expect(registered.status).toBe(201);
    expect(registered.body.user?.accountStatus).toBe("pending");
    const pendingToken = String(registered.body.token);

    const blocked = await request(app)
      .get("/api/notifications")
      .set(bearer(pendingToken));
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe("ACCOUNT_PENDING");

    const me = await request(app).get("/api/auth/me").set(bearer(pendingToken));
    expect(me.status).toBe(200);
    expect(me.body.user?.accountStatus).toBe("pending");

    const admin = await registerTestUser(app);
    userIds.push(String(admin.user.id));
    await setUserRole(String(admin.user.id), "admin");
    const adminDenied = await request(app)
      .patch(`/api/admin/users/${registered.body.user.id}/account-approval`)
      .set(bearer(admin.token))
      .send({ action: "approve" });
    expect(adminDenied.status).toBe(403);

    const superAdmin = await registerTestUser(app);
    userIds.push(String(superAdmin.user.id));
    await setUserRole(String(superAdmin.user.id), "super_admin");
    const approved = await request(app)
      .patch(`/api/admin/users/${registered.body.user.id}/account-approval`)
      .set(bearer(superAdmin.token))
      .send({ action: "approve" });
    expect(approved.status).toBe(200);
    expect(approved.body.user?.accountStatus).toBe("approved");

    const inbox = await request(app)
      .get("/api/notifications")
      .set(bearer(pendingToken));
    expect(inbox.status).toBe(200);
  });
});
