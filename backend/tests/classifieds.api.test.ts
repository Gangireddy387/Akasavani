import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("classifieds moderation API", () => {
  it("holds citizen listings for review and lets another user report them after approval", async () => {
    const seller = await registerTestUser(app);
    const buyer = await registerTestUser(app);
    const admin = await registerTestUser(app);
    await setUserRole(String(admin.user.id), "admin");

    const created = await request(app)
      .post("/api/classifieds")
      .set(bearer(seller.token))
      .send({
        title: "Vitest bicycle",
        description: "Used bicycle in good condition for local pickup.",
        category: "vehicles",
        price: "2500",
      });
    expect(created.status).toBe(201);
    const listingId = String(created.body.classified?.id);
    expect(created.body.classified?.status).toBe("pending");

    const publicList = await request(app).get(
      `/api/classifieds?district=${encodeURIComponent("YSR Kadapa")}`,
    );
    expect(publicList.status).toBe(200);
    expect(
      publicList.body.classifieds?.some((c: { id: string }) => c.id === listingId),
    ).toBe(false);

    const mine = await request(app).get("/api/classifieds/mine").set(bearer(seller.token));
    expect(mine.status).toBe(200);
    expect(mine.body.classifieds?.some((c: { id: string }) => c.id === listingId)).toBe(true);

    const hiddenPending = await request(app).get(`/api/classifieds/${listingId}`);
    expect(hiddenPending.status).toBe(404);
    const ownerPending = await request(app)
      .get(`/api/classifieds/${listingId}`)
      .set(bearer(seller.token));
    expect(ownerPending.status).toBe(200);
    expect(ownerPending.body.classified?.id).toBe(listingId);

    const approved = await request(app)
      .patch(`/api/admin/classifieds/${listingId}/status`)
      .set(bearer(admin.token))
      .send({ status: "approved" });
    expect(approved.status).toBe(200);

    const listed = await request(app).get(
      `/api/classifieds?district=${encodeURIComponent("YSR Kadapa")}`,
    );
    expect(listed.body.classifieds?.some((c: { id: string }) => c.id === listingId)).toBe(true);

    const opened = await request(app).get(`/api/classifieds/${listingId}`);
    expect(opened.status).toBe(200);
    expect(opened.body.classified?.id).toBe(listingId);
    expect(opened.body.classified?.posterPhone).toBeFalsy();

    const flagged = await request(app)
      .post(`/api/classifieds/${listingId}/report`)
      .set(bearer(buyer.token))
      .send({ reason: "Looks like a scam listing" });
    expect(flagged.status).toBe(201);

    await query(`DELETE FROM classifieds WHERE id = $1`, [listingId]);
  });
});
