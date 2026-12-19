import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe("web push", () => {
  it("rejects unauthenticated VAPID lookup", async () => {
    const res = await request(app).get("/api/notifications/push/vapid");
    expect(res.status).toBe(401);
  });

  it.skipIf(!dbUp)("returns a VAPID public key payload for a signed-in user", async () => {
    const session = await registerTestUser(app);
    const res = await request(app).get("/api/notifications/push/vapid").set(bearer(session.token));
    expect(res.status).toBe(200);
    expect(typeof res.body.publicKey).toBe("string");
    expect(typeof res.body.configured).toBe("boolean");
  });

  it.skipIf(!dbUp)("stores a push subscription for the signed-in user", async () => {
    const session = await registerTestUser(app);
    const res = await request(app)
      .post("/api/notifications/push/subscribe")
      .set(bearer(session.token))
      .send({
        endpoint: `https://push.example.test/${session.user.id}`,
        keys: {
          p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
          auth: "tBHItJI5svbpez7KI4CCXg",
        },
      });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});
