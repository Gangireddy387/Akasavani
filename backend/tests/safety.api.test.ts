import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("safety API", () => {
  it("requires a report reason, blocks a user, and lets the author appeal a hidden post", async () => {
    const author = await registerTestUser(app);
    const viewer = await registerTestUser(app);
    const admin = await registerTestUser(app);
    await setUserRole(String(author.user.id), "reporter");
    await setUserRole(String(admin.user.id), "admin");

    const posted = await request(app)
      .post("/api/posts")
      .set(bearer(author.token))
      .send({
        title: "Vitest safety post",
        body: "A neighbourhood update used to test reporting and blocks.",
        type: "general",
      });
    expect(posted.status).toBe(201);
    const postId = String(posted.body.post?.id);

    const noReason = await request(app)
      .post(`/api/posts/${postId}/report`)
      .set(bearer(viewer.token))
      .send({});
    expect(noReason.status).toBe(400);

    const reported = await request(app)
      .post(`/api/posts/${postId}/report`)
      .set(bearer(viewer.token))
      .send({ reason: "spam" });
    expect(reported.status).toBe(200);

    const blocked = await request(app)
      .post(`/api/safety/blocks/${author.user.id}`)
      .set(bearer(viewer.token));
    expect(blocked.status).toBe(201);

    const chat = await request(app)
      .post("/api/chat/conversations/direct")
      .set(bearer(viewer.token))
      .send({ userId: author.user.id, note: "Hi" });
    expect(chat.status).toBe(403);

    await request(app)
      .post(`/api/admin/posts/${postId}/hide`)
      .set(bearer(admin.token))
      .send({ hidden: true });

    const hidden = await request(app).get("/api/safety/hidden-posts").set(bearer(author.token));
    expect(hidden.status).toBe(200);
    expect(hidden.body.posts?.some((p: { id: string }) => p.id === postId)).toBe(true);

    const appeal = await request(app)
      .post("/api/safety/appeals")
      .set(bearer(author.token))
      .send({ postId, body: "This was a normal local update, please restore it." });
    expect(appeal.status).toBe(201);

    const desk = await request(app).get("/api/admin/appeals?limit=100").set(bearer(admin.token));
    expect(desk.status).toBe(200);
    const appealId = String(desk.body.appeals?.find((a: { postId: string }) => a.postId === postId)?.id);
    expect(appealId.length).toBeGreaterThan(0);

    const accepted = await request(app)
      .patch(`/api/admin/appeals/${appealId}`)
      .set(bearer(admin.token))
      .send({ action: "accept" });
    expect(accepted.status).toBe(200);

    await query(`DELETE FROM posts WHERE id = $1`, [postId]);
  });
});
