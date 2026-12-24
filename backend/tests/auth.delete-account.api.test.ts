import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { signAccessToken } from "../src/shared/middleware/auth.middleware.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("account deletion", () => {
  it("deletes the signed-in account after password and DELETE confirmation", async () => {
    const session = await registerTestUser(app);
    const userId = String(session.user.id);
    const email = String(session.user.email);

    const missing = await request(app)
      .delete("/api/auth/me")
      .set(bearer(session.token))
      .send({ password: "testpass123" });
    expect(missing.status).toBe(400);

    const wrong = await request(app)
      .delete("/api/auth/me")
      .set(bearer(session.token))
      .send({ password: "wrong-password", confirm: "DELETE" });
    expect(wrong.status).toBe(401);

    const removed = await request(app)
      .delete("/api/auth/me")
      .set(bearer(session.token))
      .send({ password: "testpass123", confirm: "DELETE" });
    expect(removed.status).toBe(200);
    expect(removed.body.ok).toBe(true);

    const gone = await query(`SELECT id FROM users WHERE id = $1`, [userId]);
    expect(gone.rowCount).toBe(0);

    const login = await request(app).post("/api/auth/login").send({
      email,
      password: "testpass123",
    });
    expect(login.status).toBe(403);
    expect(login.body.code).toBe("ACCOUNT_REMOVED");

    const me = await request(app).get("/api/auth/me").set(bearer(session.token));
    expect(me.status).toBe(401);

    const later = signAccessToken(userId);
    const stale = await request(app).get("/api/auth/me").set(bearer(later.token));
    expect(stale.status).toBe(401);
    expect(stale.body.code).toBe("ACCOUNT_REMOVED");

    await query(`DELETE FROM removed_accounts WHERE email = $1`, [email]);
  });
});
