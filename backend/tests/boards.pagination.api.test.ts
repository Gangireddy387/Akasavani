import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("service board pagination", () => {
  it("returns a cursor page for jobs, events, civic, alerts, classifieds, and notifications", async () => {
    const admin = await registerTestUser(app);
    const citizen = await registerTestUser(app);
    await setUserRole(String(admin.user.id), "admin");
    const district = "YSR Kadapa";
    const jobIds: string[] = [];
    const eventIds: string[] = [];
    const civicIds: string[] = [];
    const alertIds: string[] = [];
    const classifiedIds: string[] = [];
    const notificationIds: string[] = [];

    try {
      for (let i = 0; i < 3; i += 1) {
        const job = await request(app)
          .post("/api/jobs")
          .set(bearer(admin.token))
          .send({
            title: `Gap24 job ${i} ${nanoid(6)}`,
            company: "Local Mart",
            description: "Need a helper for evening shifts at the shop.",
          });
        expect(job.status).toBe(201);
        jobIds.push(String(job.body.job.id));

        const event = await request(app)
          .post("/api/events")
          .set(bearer(citizen.token))
          .send({
            title: `Gap24 event ${i}`,
            description: "Village meeting at the hall.",
            venue: "Panchayat hall",
            startsAt: new Date(Date.now() + (i + 1) * 86400000).toISOString(),
          });
        expect(event.status).toBe(201);
        eventIds.push(String(event.body.event.id));

        const civic = await request(app)
          .post("/api/civic")
          .set(bearer(citizen.token))
          .send({
            category: "roads",
            title: `Gap24 civic ${i}`,
            description: "Pothole near the bus stand.",
          });
        expect(civic.status).toBe(201);
        civicIds.push(String(civic.body.report.id));

        const alert = await request(app)
          .post("/api/alerts")
          .set(bearer(admin.token))
          .send({
            title: `Gap24 alert ${i}`,
            body: "Water supply pause this evening.",
          });
        expect(alert.status).toBe(201);
        alertIds.push(String(alert.body.alert.id));

        const classified = await request(app)
          .post("/api/classifieds")
          .set(bearer(admin.token))
          .send({
            title: `Gap24 listing ${i}`,
            description: "Used bicycle in good condition.",
          });
        expect(classified.status).toBe(201);
        classifiedIds.push(String(classified.body.classified.id));

        const notificationId = nanoid();
        notificationIds.push(notificationId);
        await query(
          `INSERT INTO notifications (id, user_id, title, body, created_at)
           VALUES ($1,$2,$3,$4, NOW() + ($5 || ' seconds')::interval)`,
          [notificationId, String(citizen.user.id), `Gap24 note ${i}`, "hello", String(i)],
        );
      }

      async function assertPaged(
        path: string,
        key: string,
        token: string,
        extra = "",
      ) {
        const first = await request(app)
          .get(`${path}?district=${encodeURIComponent(district)}&limit=2${extra}`)
          .set(bearer(token));
        expect(first.status).toBe(200);
        expect(first.body[key]).toHaveLength(2);
        expect(first.body.hasMore).toBe(true);
        expect(first.body.nextCursor).toBeTruthy();
        const older = await request(app)
          .get(
            `${path}?district=${encodeURIComponent(district)}&limit=2&cursor=${encodeURIComponent(
              String(first.body.nextCursor),
            )}${extra}`,
          )
          .set(bearer(token));
        expect(older.status).toBe(200);
        const firstIds = new Set(
          (first.body[key] as Array<{ id: string }>).map((row) => row.id),
        );
        const olderIds = (older.body[key] as Array<{ id: string }>).map((row) => row.id);
        expect(olderIds.some((id) => firstIds.has(id))).toBe(false);
        expect(olderIds.length).toBeGreaterThan(0);
      }

      await assertPaged("/api/jobs", "jobs", citizen.token);
      await assertPaged("/api/events", "events", citizen.token);
      await assertPaged("/api/civic", "reports", citizen.token);
      await assertPaged("/api/alerts", "alerts", citizen.token);
      await assertPaged("/api/classifieds", "classifieds", citizen.token);

      const firstNotes = await request(app)
        .get("/api/notifications?limit=2")
        .set(bearer(citizen.token));
      expect(firstNotes.status).toBe(200);
      expect(firstNotes.body.notifications).toHaveLength(2);
      expect(firstNotes.body.hasMore).toBe(true);
      const olderNotes = await request(app)
        .get(
          `/api/notifications?limit=2&cursor=${encodeURIComponent(
            String(firstNotes.body.nextCursor),
          )}`,
        )
        .set(bearer(citizen.token));
      expect(olderNotes.status).toBe(200);
      expect(olderNotes.body.notifications.length).toBeGreaterThan(0);
    } finally {
      if (jobIds.length) {
        await query(`DELETE FROM jobs WHERE id = ANY($1::text[])`, [jobIds]);
      }
      if (eventIds.length) {
        await query(`DELETE FROM events WHERE id = ANY($1::text[])`, [eventIds]);
      }
      if (civicIds.length) {
        await query(`DELETE FROM civic_reports WHERE id = ANY($1::text[])`, [civicIds]);
      }
      if (alertIds.length) {
        await query(`DELETE FROM local_alerts WHERE id = ANY($1::text[])`, [alertIds]);
      }
      if (classifiedIds.length) {
        await query(`DELETE FROM classifieds WHERE id = ANY($1::text[])`, [classifiedIds]);
      }
      if (notificationIds.length) {
        await query(`DELETE FROM notifications WHERE id = ANY($1::text[])`, [
          notificationIds,
        ]);
      }
    }
  });
});
