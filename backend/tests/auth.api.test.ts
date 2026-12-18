import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { signToken } from "../src/shared/middleware/auth.middleware.js";

const app = createApp();

describe("auth API gates", () => {
  it("rejects /api/auth/me without bearer", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("rejects /api/auth/me with invalid bearer", async () => {
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer not-a-real-token");
    expect(res.status).toBe(401);
  });

  it("accepts shaped bearer but 401/404 when user missing", async () => {
    const token = signToken("00000000-0000-4000-8000-000000000099");
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    // Token parses; user lookup fails → 401 or 404 depending on route
    expect([401, 404]).toContain(res.status);
  });
});
