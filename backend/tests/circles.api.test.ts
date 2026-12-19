import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("circles privacy API", () => {
  it("keeps circle posts member-only and records the owner", async () => {
    const owner = await registerTestUser(app);
    const outsider = await registerTestUser(app);
    await setUserRole(String(owner.user.id), "reporter");

    const created = await request(app)
      .post("/api/circles")
      .set(bearer(owner.token))
      .send({
        name: "Vitest ward circle",
        description: "Private updates for members only.",
        category: "ward",
      });
    expect(created.status).toBe(201);
    const circleId = String(created.body.circle?.id);
    expect(created.body.circle?.ownerId).toBe(String(owner.user.id));

    const posted = await request(app)
      .post("/api/posts")
      .set(bearer(owner.token))
      .send({
        title: "Ward notice",
        body: "Water tanker arrives at 7am tomorrow.",
        type: "general",
        circleId,
      });
    expect(posted.status).toBe(201);
    const postId = String(posted.body.post?.id);

    const leaked = await request(app)
      .get("/api/circles/" + circleId + "/posts")
      .set(bearer(outsider.token));
    expect(leaked.status).toBe(403);

    const detail = await request(app).get(`/api/posts/${postId}`).set(bearer(outsider.token));
    expect(detail.status).toBe(404);

    const publicFeed = await request(app).get(
      `/api/posts?district=${encodeURIComponent("YSR Kadapa")}`,
    );
    expect(publicFeed.body.posts?.some((p: { id: string }) => p.id === postId)).toBe(false);

    const memberPosts = await request(app)
      .get(`/api/circles/${circleId}/posts`)
      .set(bearer(owner.token));
    expect(memberPosts.status).toBe(200);
    expect(memberPosts.body.posts?.some((p: { id: string }) => p.id === postId)).toBe(true);

    await query(`DELETE FROM posts WHERE id = $1`, [postId]);
    await query(`DELETE FROM user_circles WHERE circle_id = $1`, [circleId]);
    await query(`DELETE FROM circles WHERE id = $1`, [circleId]);
  });
});
