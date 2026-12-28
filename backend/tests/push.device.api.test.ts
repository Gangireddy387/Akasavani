import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

function fakeFcmToken(seed: string) {
  return `fcm-test-${seed}-${"x".repeat(40)}`;
}

describe("native device push", () => {
  it("rejects unauthenticated device registration", async () => {
    const res = await request(app)
      .post("/api/notifications/push/device")
      .send({ token: fakeFcmToken("anon"), platform: "android" });
    expect(res.status).toBe(401);
  });

  it.skipIf(!dbUp)("rejects a malformed token", async () => {
    const session = await registerTestUser(app);
    const res = await request(app)
      .post("/api/notifications/push/device")
      .set(bearer(session.token))
      .send({ token: "short" });
    expect(res.status).toBe(400);
  });

  it.skipIf(!dbUp)("stores, moves, and removes a device token", async () => {
    const first = await registerTestUser(app);
    const second = await registerTestUser(app);
    const token = fakeFcmToken(String(first.user.id));

    const saved = await request(app)
      .post("/api/notifications/push/device")
      .set(bearer(first.token))
      .send({ token, platform: "android" });
    expect(saved.status).toBe(200);
    expect(saved.body.ok).toBe(true);
    expect(typeof saved.body.configured).toBe("boolean");

    // Same phone, different account: the token follows the latest sign-in.
    await request(app)
      .post("/api/notifications/push/device")
      .set(bearer(second.token))
      .send({ token, platform: "android" });
    const owner = await query<{ user_id: string }>(
      `SELECT user_id FROM device_push_tokens WHERE token = $1`,
      [token],
    );
    expect(owner.rows[0]?.user_id).toBe(second.user.id);

    const removed = await request(app)
      .post("/api/notifications/push/device/unregister")
      .set(bearer(second.token))
      .send({ token });
    expect(removed.status).toBe(200);
    const left = await query(`SELECT 1 FROM device_push_tokens WHERE token = $1`, [token]);
    expect(left.rowCount).toBe(0);
  });

  it.skipIf(!dbUp)("lets a pending account register its phone", async () => {
    const session = await registerTestUser(app);
    await query(`UPDATE users SET account_status = 'pending' WHERE id = $1`, [session.user.id]);
    const res = await request(app)
      .post("/api/notifications/push/device")
      .set(bearer(session.token))
      .send({ token: fakeFcmToken(`pending-${String(session.user.id)}`) });
    expect(res.status).toBe(200);
  });
});
