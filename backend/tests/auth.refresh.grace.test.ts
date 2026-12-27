import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { verifyRefreshToken } from "../src/shared/middleware/auth.middleware.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

async function loginTokens() {
  const session = await registerTestUser(app);
  const login = await request(app).post("/api/auth/login").send({
    email: String(session.user.email),
    password: "testpass123",
  });
  expect(login.status).toBe(200);
  return { refreshToken: String(login.body.refreshToken), token: String(login.body.token) };
}

describe.skipIf(!dbUp)("refresh token rotation grace", () => {
  it("accepts a just-rotated token again when the first response was lost", async () => {
    const { refreshToken } = await loginTokens();
    const first = await request(app).post("/api/auth/refresh").send({ refreshToken });
    expect(first.status).toBe(200);

    const retry = await request(app).post("/api/auth/refresh").send({ refreshToken });
    expect(retry.status).toBe(200);
    expect(retry.body.token).toBeTruthy();
  });

  it("rejects a rotated token once the grace window has passed", async () => {
    const { refreshToken } = await loginTokens();
    const first = await request(app).post("/api/auth/refresh").send({ refreshToken });
    expect(first.status).toBe(200);

    const jti = verifyRefreshToken(refreshToken)?.jti;
    expect(jti).toBeTruthy();
    await query(`UPDATE refresh_tokens SET rotated_at = NOW() - interval '5 minutes' WHERE id = $1`, [jti]);
    const late = await request(app).post("/api/auth/refresh").send({ refreshToken });
    expect(late.status).toBe(401);
  });

  it("rejects a rotated token after logout", async () => {
    const { refreshToken } = await loginTokens();
    const first = await request(app).post("/api/auth/refresh").send({ refreshToken });
    expect(first.status).toBe(200);

    const logout = await request(app)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${first.body.token}`)
      .send({});
    expect(logout.status).toBeLessThan(300);

    const reused = await request(app).post("/api/auth/refresh").send({ refreshToken });
    expect(reused.status).toBe(401);
  });
});
