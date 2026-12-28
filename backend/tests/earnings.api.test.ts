import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { accrueViewBonuses, getPayoutSettings } from "../src/modules/earnings/earnings.service.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

async function publish(token: string, type = "news") {
  const res = await request(app)
    .post("/api/posts")
    .set(bearer(token))
    .send({ title: `Earnings story ${Date.now()}`, body: "A local story for pay review.", type });
  expect(res.status).toBe(201);
  return String(res.body.post.id);
}

describe.skipIf(!dbUp)("reporter earnings", () => {
  it("queues reporter stories, reviews them in scope, adds the views bonus and records a payout", async () => {
    const reporter = await registerTestUser(app, { district: `Paytown${Date.now()}` });
    const reporterId = String(reporter.user.id);
    await setUserRole(reporterId, "reporter");
    await query(`UPDATE users SET upi_vpa = 'reporter@upi' WHERE id = $1`, [reporterId]);

    const citizen = await registerTestUser(app);
    const outsider = await registerTestUser(app, { district: "Somewhere Else" });
    await setUserRole(String(outsider.user.id), "admin");
    const boss = await registerTestUser(app);
    await setUserRole(String(boss.user.id), "super_admin");

    const settings = await getPayoutSettings();
    const postId = await publish(reporter.token);
    await publish(citizen.token);
    await publish(reporter.token, "live").catch(() => undefined);

    const mine = await request(app).get("/api/earnings/me").set(bearer(reporter.token));
    expect(mine.status).toBe(200);
    expect(mine.body.isReporter).toBe(true);
    expect(mine.body.totals.pending).toEqual({ paise: settings.storyPaise, count: 1 });
    const earningId = mine.body.earnings[0].id as string;
    expect(mine.body.earnings[0]).toMatchObject({ postId, kind: "story", status: "pending" });

    const outsideQueue = await request(app).get("/api/earnings/review").set(bearer(outsider.token));
    expect(outsideQueue.status).toBe(200);
    expect(outsideQueue.body.items.map((i: { id: string }) => i.id)).not.toContain(earningId);
    const outsideReview = await request(app)
      .post(`/api/earnings/review/${earningId}`)
      .set(bearer(outsider.token))
      .send({ decision: "approve" });
    expect(outsideReview.status).toBe(404);

    expect((await request(app).get("/api/earnings/review").set(bearer(citizen.token))).status).toBe(403);
    expect((await request(app).get("/api/earnings/payable").set(bearer(outsider.token))).status).toBe(403);

    const queue = await request(app).get("/api/earnings/review").set(bearer(boss.token));
    expect(queue.body.items.map((i: { id: string }) => i.id)).toContain(earningId);

    const approved = await request(app)
      .post(`/api/earnings/review/${earningId}`)
      .set(bearer(boss.token))
      .send({ decision: "approve" });
    expect(approved.status).toBe(200);
    expect(approved.body.earning.status).toBe("approved");

    const again = await request(app)
      .post(`/api/earnings/review/${earningId}`)
      .set(bearer(boss.token))
      .send({ decision: "reject" });
    expect(again.status).toBe(404);

    await query(`UPDATE posts SET view_count = $2 WHERE id = $1`, [postId, settings.viewsBonusThreshold]);
    expect(await accrueViewBonuses(postId)).toBe(1);
    expect(await accrueViewBonuses(postId)).toBe(0);

    const expected = settings.storyPaise + settings.viewsBonusPaise;
    const payable = await request(app).get("/api/earnings/payable").set(bearer(boss.token));
    expect(payable.status).toBe(200);
    const row = payable.body.reporters.find((r: { reporterId: string }) => r.reporterId === reporterId);
    expect(row).toMatchObject({ amountPaise: expected, items: 2, upiVpa: "reporter@upi" });

    const stale = await request(app)
      .post("/api/earnings/payouts")
      .set(bearer(boss.token))
      .send({ reporterId, expectedPaise: expected + 100, reference: "UTR123456" });
    expect(stale.status).toBe(409);

    const paid = await request(app)
      .post("/api/earnings/payouts")
      .set(bearer(boss.token))
      .send({ reporterId, expectedPaise: expected, reference: "UTR123456" });
    expect(paid.status).toBe(201);
    expect(paid.body.payout).toMatchObject({ amountPaise: expected, upiVpa: "reporter@upi" });

    const after = await request(app).get("/api/earnings/me").set(bearer(reporter.token));
    expect(after.body.totals.paid).toEqual({ paise: expected, count: 2 });
    expect(after.body.totals.approved.count).toBe(0);
    expect(after.body.payouts[0].reference).toBe("UTR123456");

    const empty = await request(app)
      .post("/api/earnings/payouts")
      .set(bearer(boss.token))
      .send({ reporterId, expectedPaise: expected, reference: "UTR999999" });
    expect(empty.status).toBe(409);
  });

  it("lets only the super admin change rates", async () => {
    const admin = await registerTestUser(app);
    await setUserRole(String(admin.user.id), "admin");
    const boss = await registerTestUser(app);
    await setUserRole(String(boss.user.id), "super_admin");
    const before = await getPayoutSettings();

    const denied = await request(app)
      .put("/api/earnings/settings")
      .set(bearer(admin.token))
      .send({ storyRupees: 75 });
    expect(denied.status).toBe(403);

    try {
      const res = await request(app)
        .put("/api/earnings/settings")
        .set(bearer(boss.token))
        .send({ storyRupees: 75.5, viewsBonusThreshold: 2500 });
      expect(res.status).toBe(200);
      expect(res.body.settings).toMatchObject({
        storyPaise: 7550,
        viewsBonusThreshold: 2500,
        viewsBonusPaise: before.viewsBonusPaise,
      });
    } finally {
      await query(
        `UPDATE payout_settings SET story_paise = $1, views_bonus_threshold = $2 WHERE id = 1`,
        [before.storyPaise, before.viewsBonusThreshold],
      );
    }
  });
});
