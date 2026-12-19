import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("civic follow-up API", () => {
  it("lets the reporter list and follow up, and lets admin change status", async () => {
    const reporter = await registerTestUser(app);
    const admin = await registerTestUser(app);
    const other = await registerTestUser(app);
    await setUserRole(String(admin.user.id), "admin");

    const created = await request(app)
      .post("/api/civic")
      .set(bearer(reporter.token))
      .send({
        category: "roads",
        title: "Pothole near bus stand",
        description: "Deep pothole on the main road after the rains.",
      });
    expect(created.status).toBe(201);
    const reportId = String(created.body.report?.id);
    expect(reportId.length).toBeGreaterThan(0);

    const mine = await request(app).get("/api/civic/mine").set(bearer(reporter.token));
    expect(mine.status).toBe(200);
    expect(mine.body.reports?.some((r: { id: string }) => r.id === reportId)).toBe(true);

    const stranger = await request(app)
      .post(`/api/civic/${reportId}/updates`)
      .set(bearer(other.token))
      .send({ body: "I also saw this" });
    expect(stranger.status).toBe(403);

    const follow = await request(app)
      .post(`/api/civic/${reportId}/updates`)
      .set(bearer(reporter.token))
      .send({ body: "Still unrepaired this morning." });
    expect(follow.status).toBe(201);

    const detail = await request(app).get(`/api/civic/${reportId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.updates?.length).toBeGreaterThanOrEqual(1);

    const citizenStatus = await request(app)
      .patch(`/api/civic/${reportId}/status`)
      .set(bearer(reporter.token))
      .send({ status: "in_progress" });
    expect(citizenStatus.status).toBe(403);

    const adminStatus = await request(app)
      .patch(`/api/civic/${reportId}/status`)
      .set(bearer(admin.token))
      .send({ status: "in_progress" });
    expect(adminStatus.status).toBe(200);
    expect(adminStatus.body.report?.status).toBe("in_progress");

    const desk = await request(app)
      .get("/api/admin/civic?status=all&limit=100")
      .set(bearer(admin.token));
    expect(desk.status).toBe(200);
    expect(desk.body.reports?.some((r: { id: string }) => r.id === reportId)).toBe(true);

    await query(`DELETE FROM civic_reports WHERE id = $1`, [reportId]);
  });
});
