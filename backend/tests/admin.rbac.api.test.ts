import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe("admin API — unauthenticated", () => {
  it("GET /api/admin/users returns 401 without bearer", async () => {
    const res = await request(app).get("/api/admin/users");
    expect(res.status).toBe(401);
  });
});

describe.skipIf(!dbUp)("admin API — citizen RBAC", () => {
  it("citizen token cannot list admin users", async () => {
    const { token, agent } = await registerTestUser(app);
    const res = await agent.get("/api/admin/users").set(bearer(token));
    expect([401, 403]).toContain(res.status);
  });

  it("citizen token cannot hide posts", async () => {
    const { token, agent } = await registerTestUser(app);
    const res = await agent
      .post("/api/admin/posts/fake-post-id/hide")
      .set(bearer(token))
      .send({});
    expect([401, 403]).toContain(res.status);
  });

  it("citizen token cannot list moderation reports", async () => {
    const { token, agent } = await registerTestUser(app);
    const res = await agent.get("/api/admin/reports").set(bearer(token));
    expect([401, 403]).toContain(res.status);
  });
});