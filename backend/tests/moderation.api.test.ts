import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { POST_LIMIT } from "../src/modules/moderation/moderation.service.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

const SPAM =
  "Earn money from home, 100% guaranteed income! Click here https://a.top/x https://b.xyz/y https://c.club/z";

describe.skipIf(!dbUp)("automatic moderation", () => {
  it("rejects abuse, holds spam for review and lets an admin restore it", async () => {
    const district = `Modtown${Date.now()}`;
    const citizen = await registerTestUser(app, { district });
    const admin = await registerTestUser(app, { district });
    await setUserRole(String(admin.user.id), "admin");

    const abusive = await request(app)
      .post("/api/posts")
      .set(bearer(citizen.token))
      .send({ title: "Road news", body: "The contractor is a b1tch, fix the road", type: "news" });
    expect(abusive.status).toBe(422);
    expect(abusive.body.code).toBe("abusive");

    const spam = await request(app)
      .post("/api/posts")
      .set(bearer(citizen.token))
      .send({ title: "Great offer for everyone", body: SPAM, type: "general" });
    expect(spam.status).toBe(201);
    expect(spam.body.held).toBe(true);
    const postId = String(spam.body.post.id);

    const stored = await query(`SELECT hidden, auto_flag FROM posts WHERE id = $1`, [postId]);
    expect(stored.rows[0].hidden).toBe(true);
    expect(String(stored.rows[0].auto_flag)).toMatch(/^spam:.*links/);

    const feed = await request(app).get(`/api/posts?district=${encodeURIComponent(district)}`);
    expect((feed.body.posts as { id: string }[]).map((p) => p.id)).not.toContain(postId);

    const alerts = await query(
      `SELECT 1 FROM notifications WHERE user_id = $1 AND kind = 'moderation' AND href = '/app/admin#reports'`,
      [admin.user.id],
    );
    expect(alerts.rowCount).toBeGreaterThan(0);

    const queue = await request(app).get("/api/admin/reports").set(bearer(admin.token));
    expect(queue.status).toBe(200);
    expect(queue.body.reports[0]).toMatchObject({ postId, hidden: true });
    expect(queue.body.reports[0].autoFlag).toMatch(/^spam:/);

    const restore = await request(app)
      .post(`/api/admin/posts/${postId}/hide`)
      .set(bearer(admin.token))
      .send({ hidden: false });
    expect(restore.status).toBe(200);
    const after = await query(`SELECT hidden, auto_flag FROM posts WHERE id = $1`, [postId]);
    expect(after.rows[0]).toMatchObject({ hidden: false, auto_flag: null });

    const again = await request(app)
      .post("/api/posts")
      .set(bearer(citizen.token))
      .send({ title: "Great offer for everyone", body: SPAM, type: "general" });
    expect(again.status).toBe(409);
  });

  it("slows down floods but trusts reporters", async () => {
    const district = `Floodtown${Date.now()}`;
    const citizen = await registerTestUser(app, { district });
    for (let i = 0; i < POST_LIMIT.count; i += 1) {
      const ok = await request(app)
        .post("/api/posts")
        .set(bearer(citizen.token))
        .send({ title: `Update number ${i}`, body: `Local update ${i} for the area.`, type: "general" });
      expect(ok.status).toBe(201);
    }
    const blocked = await request(app)
      .post("/api/posts")
      .set(bearer(citizen.token))
      .send({ title: "One more update", body: "Another local update.", type: "general" });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe("too_fast");

    const reporter = await registerTestUser(app, { district });
    await setUserRole(String(reporter.user.id), "reporter");
    const promo = await request(app)
      .post("/api/posts")
      .set(bearer(reporter.token))
      .send({ title: "Sponsored event coverage", body: SPAM, type: "news" });
    expect(promo.status).toBe(201);
    expect(promo.body.held).toBeUndefined();

    const postId = String(promo.body.post.id);
    const commenter = await registerTestUser(app, { district });
    const swear = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set(bearer(commenter.token))
      .send({ body: "madarchod" });
    expect(swear.status).toBe(422);
    const first = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set(bearer(commenter.token))
      .send({ body: "Nice coverage" });
    expect(first.status).toBe(201);
    const repeat = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set(bearer(commenter.token))
      .send({ body: "Nice coverage" });
    expect(repeat.status).toBe(409);
  });
});
