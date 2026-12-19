import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("live session host phone", () => {
  it("hides the host phone from other signed-in viewers", async () => {
    const host = await registerTestUser(app);
    const viewer = await registerTestUser(app);
    await setUserRole(String(host.user.id), "politician");
    const hostPhone = `9${String(Date.now()).slice(-9)}`;
    await query(`UPDATE users SET phone = $2 WHERE id = $1`, [
      String(host.user.id),
      hostPhone,
    ]);

    const sessionId = nanoid();
    try {
      await query(
        `INSERT INTO live_sessions
          (id, host_id, kind, title, description, scheduled_at, status, state, district, mandal, village)
         VALUES ($1,$2,'live',$3,'',NOW() + interval '1 hour','approved',$4,$5,$6,$7)`,
        [
          sessionId,
          String(host.user.id),
          "Phone leak check",
          String(host.user.state || "Andhra Pradesh"),
          String(host.user.district || "YSR Kadapa"),
          String(host.user.mandal || "Kadapa"),
          String(host.user.village || "Test Village"),
        ],
      );

      const asViewer = await request(app)
        .get(`/api/live/${sessionId}`)
        .set(bearer(viewer.token));
      expect(asViewer.status).toBe(200);
      expect(asViewer.body.session?.hostPhone).toBeUndefined();

      const asHost = await request(app)
        .get(`/api/live/${sessionId}`)
        .set(bearer(host.token));
      expect(asHost.status).toBe(200);
      expect(asHost.body.session?.hostPhone).toBe(hostPhone);
    } finally {
      await query(`DELETE FROM live_sessions WHERE id = $1`, [sessionId]);
    }
  });
});
