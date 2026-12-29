import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

function anonId() {
  return `anon_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

describe("analytics ingest", () => {
  it("rejects events outside the allowlist", async () => {
    const res = await request(app)
      .post("/api/analytics/events")
      .send({ anonId: anonId(), events: [{ name: "drop_table" }] });
    expect(res.status).toBe(400);
  });

  it("rejects an invalid anonymous id", async () => {
    const res = await request(app)
      .post("/api/analytics/events")
      .send({ anonId: "x", events: [{ name: "page_view", path: "/app" }] });
    expect(res.status).toBe(400);
  });

  it.skipIf(!dbUp)("stores guest page views without the query string", async () => {
    const id = anonId();
    const res = await request(app)
      .post("/api/analytics/events")
      .send({
        anonId: id,
        platform: "android",
        events: [
          { name: "page_view", path: "/app?post=abc&q=secret", props: { district: "YSR Kadapa" } },
        ],
      });
    expect(res.status).toBe(202);
    const row = await query<{ path: string; platform: string; district: string; user_id: string | null }>(
      `SELECT path, platform, district, user_id FROM analytics_events WHERE anon_id = $1`,
      [id],
    );
    expect(row.rows[0]).toMatchObject({
      path: "/app",
      platform: "android",
      district: "YSR Kadapa",
      user_id: null,
    });
  });

  it.skipIf(!dbUp)("attaches the signed-in member to events", async () => {
    const session = await registerTestUser(app);
    const id = anonId();
    await request(app)
      .post("/api/analytics/events")
      .set(bearer(session.token))
      .send({ anonId: id, events: [{ name: "app_open" }] });
    const row = await query<{ user_id: string }>(
      `SELECT user_id FROM analytics_events WHERE anon_id = $1`,
      [id],
    );
    expect(row.rows[0]?.user_id).toBe(session.user.id);
  });
});

describe("analytics summary", () => {
  it("requires sign-in", async () => {
    const res = await request(app).get("/api/analytics/summary");
    expect(res.status).toBe(401);
  });

  it.skipIf(!dbUp)("is hidden from citizens and admins", async () => {
    const citizen = await registerTestUser(app);
    const asCitizen = await request(app)
      .get("/api/analytics/summary")
      .set(bearer(citizen.token));
    expect(asCitizen.status).toBe(403);

    const admin = await registerTestUser(app);
    await setUserRole(String(admin.user.id), "admin");
    const asAdmin = await request(app).get("/api/analytics/summary").set(bearer(admin.token));
    expect(asAdmin.status).toBe(403);
  });

  it.skipIf(!dbUp)("returns metrics for a super admin", async () => {
    const boss = await registerTestUser(app);
    await setUserRole(String(boss.user.id), "super_admin");
    const res = await request(app)
      .get("/api/analytics/summary?days=7")
      .set(bearer(boss.token));
    expect(res.status).toBe(200);
    expect(res.body.days).toBe(7);
    expect(res.body.daily).toHaveLength(7);
    expect(res.body.active).toHaveProperty("dau");
    expect(res.body.funnel).toHaveProperty("pendingNow");
    expect(res.body.funnel.guestBrowse).toBeLessThanOrEqual(res.body.funnel.landing);
    expect(res.body.funnel.signupStarted).toBeLessThanOrEqual(res.body.funnel.guestBrowse);
    expect(res.body.funnel.registered).toBeLessThanOrEqual(res.body.funnel.signupStarted);
    expect(res.body.funnel.approved).toBeLessThanOrEqual(res.body.funnel.registered);
    expect(res.body.funnel).toHaveProperty("accountsRegistered");
    expect(res.body).toHaveProperty("visitors");
    expect(res.body).toHaveProperty("events");
    expect(res.body).toHaveProperty("districtVisitors");
    const platformVisitors = (res.body.platforms as Array<{ visitors: number }>).reduce(
      (sum, row) => sum + row.visitors,
      0,
    );
    expect(platformVisitors).toBe(res.body.visitors);
    const districtVisitors = (res.body.districts as Array<{ visitors: number }>).reduce(
      (sum, row) => sum + row.visitors,
      0,
    );
    expect(districtVisitors).toBeLessThanOrEqual(res.body.districtVisitors);
    expect(res.body.retention.d7).toHaveProperty("eligible");
    expect(res.body.retention.d7).toHaveProperty("returned");
    expect(res.body.shares).toHaveProperty("clicks");
    expect(res.body.shares).toHaveProperty("visits");
  });
});
