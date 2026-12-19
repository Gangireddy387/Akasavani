import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe("posts API — validation", () => {
  it("GET /api/posts without auth requires district", async () => {
    const res = await request(app).get("/api/posts");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/district/i);
  });
});

describe.skipIf(!dbUp)("posts API — authenticated smoke", () => {
  it("lists feed with district query", async () => {
    const { token, user, agent } = await registerTestUser(app);
    const district = String(user.district || "YSR Kadapa");

    const res = await agent
      .get("/api/posts")
      .query({ district })
      .set(bearer(token));

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.posts)).toBe(true);
    expect(res.body).toHaveProperty("hasMore");
  });

  it("reporter can create, list, and report a post", async () => {
    const { token, user, agent } = await registerTestUser(app);
    const userId = String(user.id);
    await setUserRole(userId, "reporter");

    const district = String(user.district || "YSR Kadapa");
    const title = `Vitest post ${Date.now()}`;
    const body = "Smoke test body for posts API.";

    const createRes = await agent
      .post("/api/posts")
      .set(bearer(token))
      .send({ title, body, type: "general", language: "en" });

    expect(createRes.status).toBe(201);
    expect(createRes.body.post?.title).toBe(title);
    const postId = String(createRes.body.post?.id);
    expect(postId.length).toBeGreaterThan(0);

    const listRes = await agent
      .get("/api/posts")
      .query({ district })
      .set(bearer(token));
    expect(listRes.status).toBe(200);
    const ids = (listRes.body.posts as { id?: string }[]).map((p) => String(p.id));
    expect(ids).toContain(postId);

    try {
      const reportRes = await agent
        .post(`/api/posts/${postId}/report`)
        .set(bearer(token))
        .send({
          reason: "vitest smoke",
          location: { label: "Kadapa test", lat: 14.47, lng: 78.82 },
        });
      expect(reportRes.status).toBe(200);
      expect(reportRes.body.ok).toBe(true);
    } finally {
      const { query } = await import("../src/shared/database/postgres.js");
      await query(`DELETE FROM posts WHERE id = $1`, [postId]);
    }
  });

  it("citizen can publish a local update", async () => {
    const { token, user, agent } = await registerTestUser(app);
    const title = `Citizen update ${Date.now()}`;
    const res = await agent
      .post("/api/posts")
      .set(bearer(token))
      .send({
        title,
        body: "A neighbour shared a local update.",
        type: "general",
      });
    expect(res.status).toBe(201);
    expect(res.body.post?.title).toBe(title);

    const district = String(user.district || "YSR Kadapa");
    const listRes = await agent
      .get("/api/posts")
      .query({ district })
      .set(bearer(token));
    expect(listRes.status).toBe(200);
    const ids = (listRes.body.posts as { id?: string }[]).map((p) => String(p.id));
    expect(ids).toContain(String(res.body.post?.id));
    const { query } = await import("../src/shared/database/postgres.js");
    await query(`DELETE FROM posts WHERE id = $1`, [String(res.body.post?.id)]);
  });

  it("citizen cannot go live from the feed", async () => {
    const { token, agent } = await registerTestUser(app);
    const res = await agent
      .post("/api/posts")
      .set(bearer(token))
      .send({
        title: "Citizen live",
        body: "Should not go live",
        type: "live",
      });
    expect(res.status).toBe(403);
  });
});

describe.skipIf(!dbUp)("posts API — public list", () => {
  it("GET /api/posts with district returns feed shape", async () => {
    const res = await request(app).get("/api/posts").query({ district: "YSR Kadapa" });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.posts)).toBe(true);
  });
});