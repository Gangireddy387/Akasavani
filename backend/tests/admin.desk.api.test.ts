import { describe, expect, it } from "vitest";
import request from "supertest";
import { nanoid } from "nanoid";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("admin desk APIs", () => {
  it("lets managers hide alerts, ban users, and read the audit log", async () => {
    const citizen = await registerTestUser(app);
    const admin = await registerTestUser(app);
    await setUserRole(String(admin.user.id), "admin");

    const denied = await request(app).get("/api/admin/alerts").set(bearer(citizen.token));
    expect(denied.status).toBe(403);

    const alertId = nanoid();
    await query(
      `INSERT INTO local_alerts
        (id, title, body, kind, severity, state, district, mandal, village, author_id)
       VALUES ($1,$2,$3,'water','warning','Andhra Pradesh','YSR Kadapa','Kadapa','Test Village',$4)`,
      [alertId, "Desk hide test", "Temporary alert for admin desk coverage.", admin.user.id],
    );

    const listed = await request(app).get("/api/admin/alerts?limit=100").set(bearer(admin.token));
    expect(listed.status).toBe(200);
    expect(listed.body.alerts?.some((a: { id: string }) => a.id === alertId)).toBe(true);

    const hidden = await request(app)
      .patch(`/api/admin/alerts/${alertId}/hidden`)
      .set(bearer(admin.token))
      .send({ hidden: true });
    expect(hidden.status).toBe(200);

    const publicList = await request(app).get("/api/alerts?district=YSR%20Kadapa");
    expect(publicList.status).toBe(200);
    expect(publicList.body.alerts?.some((a: { id: string }) => a.id === alertId)).toBe(false);

    const ban = await request(app)
      .patch(`/api/admin/users/${citizen.user.id}/ban`)
      .set(bearer(admin.token))
      .send({ banned: true, reason: "Desk test" });
    expect(ban.status).toBe(200);
    expect(ban.body.user?.banned).toBe(true);

    const login = await request(app).post("/api/auth/login").send({
      email: citizen.user.email,
      password: "testpass123",
    });
    expect(login.status).toBe(403);

    const me = await request(app).get("/api/auth/me").set(bearer(citizen.token));
    expect(me.status).toBe(403);

    const audit = await request(app).get("/api/admin/audit?limit=100").set(bearer(admin.token));
    expect(audit.status).toBe(200);
    expect(audit.body.events?.some((e: { action: string }) => e.action === "user.ban")).toBe(true);

    await query(`DELETE FROM local_alerts WHERE id = $1`, [alertId]);
    await query(`UPDATE users SET banned = false, banned_reason = NULL, banned_at = NULL WHERE id = $1`, [
      citizen.user.id,
    ]);
  });

  it("lets only a super admin delete another account", async () => {
    const citizen = await registerTestUser(app);
    const admin = await registerTestUser(app);
    const owner = await registerTestUser(app);
    await setUserRole(String(admin.user.id), "admin");
    await setUserRole(String(owner.user.id), "super_admin");

    const deniedAdmin = await request(app)
      .delete(`/api/admin/users/${citizen.user.id}`)
      .set(bearer(admin.token))
      .send({ confirm: "DELETE" });
    expect(deniedAdmin.status).toBe(403);

    const deniedSelf = await request(app)
      .delete(`/api/admin/users/${owner.user.id}`)
      .set(bearer(owner.token))
      .send({ confirm: "DELETE" });
    expect(deniedSelf.status).toBe(400);

    const removed = await request(app)
      .delete(`/api/admin/users/${citizen.user.id}`)
      .set(bearer(owner.token))
      .send({ confirm: "DELETE" });
    expect(removed.status).toBe(200);
    expect(removed.body.ok).toBe(true);

    const login = await request(app).post("/api/auth/login").send({
      email: citizen.user.email,
      password: "testpass123",
    });
    expect(login.status).toBe(403);
    expect(login.body.code).toBe("ACCOUNT_REMOVED");

    await query(`DELETE FROM users WHERE id = ANY($1::text[])`, [[admin.user.id, owner.user.id]]);
  });
});
