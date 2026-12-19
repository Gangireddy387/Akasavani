import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("post likes stay consistent", () => {
  it("keeps like_count equal to like rows after concurrent likes", async () => {
    const author = await registerTestUser(app);
    const a = await registerTestUser(app);
    const b = await registerTestUser(app);
    const created = await author.agent
      .post("/api/posts")
      .set(bearer(author.token))
      .send({
        title: `Like race ${Date.now()}`,
        body: "Concurrent like check.",
        type: "general",
      });
    expect(created.status).toBe(201);
    const postId = String(created.body.post?.id);

    const [likeA, likeB] = await Promise.all([
      a.agent.post(`/api/posts/${postId}/like`).set(bearer(a.token)).send({}),
      b.agent.post(`/api/posts/${postId}/like`).set(bearer(b.token)).send({}),
    ]);
    expect(likeA.status).toBe(200);
    expect(likeB.status).toBe(200);

    const rows = await query<{ like_count: number; likes: string }>(
      `SELECT p.like_count, COUNT(pl.user_id)::text AS likes
       FROM posts p
       LEFT JOIN post_likes pl ON pl.post_id = p.id
       WHERE p.id = $1
       GROUP BY p.like_count`,
      [postId],
    );
    expect(Number(rows.rows[0]?.like_count)).toBe(2);
    expect(Number(rows.rows[0]?.likes)).toBe(2);

    await query(`DELETE FROM posts WHERE id = $1`, [postId]);
  });
});
