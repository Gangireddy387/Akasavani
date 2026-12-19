import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("events rsvp, edit, delete, and moderation", () => {
  it("lets organizers edit, neighbours RSVP and report, and managers hide", async () => {
    const organizer = await registerTestUser(app);
    const neighbour = await registerTestUser(app);
    const admin = await registerTestUser(app);
    await setUserRole(String(admin.user.id), "admin");

    const eventId = nanoid();
    const startsAt = new Date(Date.now() + 86400000).toISOString();
    await query(
      `INSERT INTO events
        (id, title, description, venue, starts_at, state, district, mandal, village, organizer_id)
       VALUES ($1,$2,$3,$4,$5,'Andhra Pradesh','YSR Kadapa','Kadapa','Test Village',$6)`,
      [
        eventId,
        "Gap28 original gathering",
        "Original event body for mutate tests.",
        "Test Village hall",
        startsAt,
        organizer.user.id,
      ],
    );

    const deniedEdit = await request(app)
      .patch(`/api/events/${eventId}`)
      .set(bearer(neighbour.token))
      .send({
        title: "Stranger rewrite",
        description: "A neighbour should not edit this event.",
        venue: "Elsewhere",
        startsAt,
      });
    expect(deniedEdit.status).toBe(403);

    const edited = await request(app)
      .patch(`/api/events/${eventId}`)
      .set(bearer(organizer.token))
      .send({
        title: "Gap28 updated gathering",
        description: "Updated event body for mutate tests.",
        venue: "Kadapa hall",
        startsAt,
      });
    expect(edited.status).toBe(200);
    expect(edited.body.event?.title).toBe("Gap28 updated gathering");

    const rsvp = await request(app)
      .post(`/api/events/${eventId}/rsvp`)
      .set(bearer(neighbour.token))
      .send({ status: "going" });
    expect(rsvp.status).toBe(200);
    expect(rsvp.body.event?.myRsvp).toBe("going");
    expect(rsvp.body.event?.goingCount).toBe(1);

    const listed = await request(app)
      .get("/api/events?district=YSR%20Kadapa")
      .set(bearer(neighbour.token));
    expect(listed.status).toBe(200);
    const listedRow = (listed.body.events as Array<{ id: string; goingCount?: number; myRsvp?: string }>).find(
      (row) => row.id === eventId,
    );
    expect(listedRow?.goingCount).toBe(1);
    expect(listedRow?.myRsvp).toBe("going");

    const ownReport = await request(app)
      .post(`/api/events/${eventId}/report`)
      .set(bearer(organizer.token))
      .send({ reason: "Cannot report my own event" });
    expect(ownReport.status).toBe(400);

    const reported = await request(app)
      .post(`/api/events/${eventId}/report`)
      .set(bearer(neighbour.token))
      .send({ reason: "This gathering listing looks wrong" });
    expect(reported.status).toBe(201);

    const desk = await request(app).get("/api/admin/events?limit=100").set(bearer(admin.token));
    expect(desk.status).toBe(200);
    const deskRow = (desk.body.events as Array<{ id: string; reportCount?: number }>).find(
      (row) => row.id === eventId,
    );
    expect(deskRow?.reportCount).toBeGreaterThanOrEqual(1);

    const hidden = await request(app)
      .patch(`/api/admin/events/${eventId}/hidden`)
      .set(bearer(admin.token))
      .send({ hidden: true });
    expect(hidden.status).toBe(200);

    const publicList = await request(app)
      .get("/api/events?district=YSR%20Kadapa")
      .set(bearer(neighbour.token));
    expect(
      (publicList.body.events as Array<{ id: string }>).some((row) => row.id === eventId),
    ).toBe(false);

    const deleted = await request(app)
      .delete(`/api/events/${eventId}`)
      .set(bearer(organizer.token));
    expect(deleted.status).toBe(200);

    await query(`DELETE FROM users WHERE id = ANY($1::text[])`, [
      [organizer.user.id, neighbour.user.id, admin.user.id],
    ]);
  });
});
