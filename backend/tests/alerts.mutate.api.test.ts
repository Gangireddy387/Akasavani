import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("alerts edit, delete, and report", () => {
  it("lets authors edit and delete, blocks strangers, and records reports", async () => {
    const author = await registerTestUser(app);
    const stranger = await registerTestUser(app);
    const admin = await registerTestUser(app);
    await setUserRole(String(author.user.id), "reporter");
    await setUserRole(String(admin.user.id), "admin");

    const alertId = nanoid();
    await query(
      `INSERT INTO local_alerts
        (id, title, body, kind, severity, state, district, mandal, village, author_id)
       VALUES ($1,$2,$3,'water','warning','Andhra Pradesh','YSR Kadapa','Kadapa','Test Village',$4)`,
      [alertId, "Gap27 original title", "Original alert body for mutate tests.", author.user.id],
    );

    const deniedEdit = await request(app)
      .patch(`/api/alerts/${alertId}`)
      .set(bearer(stranger.token))
      .send({
        title: "Stranger rewrite",
        body: "A stranger should not change this notice.",
        kind: "power",
        severity: "urgent",
      });
    expect(deniedEdit.status).toBe(403);

    const edited = await request(app)
      .patch(`/api/alerts/${alertId}`)
      .set(bearer(author.token))
      .send({
        title: "Gap27 updated title",
        body: "Updated alert body for mutate tests.",
        kind: "power",
        severity: "urgent",
      });
    expect(edited.status).toBe(200);
    expect(edited.body.alert?.title).toBe("Gap27 updated title");
    expect(edited.body.alert?.kind).toBe("power");

    const ownReport = await request(app)
      .post(`/api/alerts/${alertId}/report`)
      .set(bearer(author.token))
      .send({ reason: "Cannot report my own notice" });
    expect(ownReport.status).toBe(400);

    const reported = await request(app)
      .post(`/api/alerts/${alertId}/report`)
      .set(bearer(stranger.token))
      .send({ reason: "This notice looks outdated" });
    expect(reported.status).toBe(201);

    const desk = await request(app).get("/api/admin/alerts?limit=100").set(bearer(admin.token));
    expect(desk.status).toBe(200);
    const deskRow = (desk.body.alerts as Array<{ id: string; reportCount?: number }>).find(
      (row) => row.id === alertId,
    );
    expect(deskRow?.reportCount).toBeGreaterThanOrEqual(1);

    const deniedDelete = await request(app)
      .delete(`/api/alerts/${alertId}`)
      .set(bearer(stranger.token));
    expect(deniedDelete.status).toBe(403);

    const deleted = await request(app)
      .delete(`/api/alerts/${alertId}`)
      .set(bearer(author.token));
    expect(deleted.status).toBe(200);

    const gone = await query(`SELECT id FROM local_alerts WHERE id = $1`, [alertId]);
    expect(gone.rowCount).toBe(0);

    await query(`DELETE FROM users WHERE id = ANY($1::text[])`, [
      [author.user.id, stranger.user.id, admin.user.id],
    ]);
  }, 15_000);
});
