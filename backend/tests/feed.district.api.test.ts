import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("feed district isolation", () => {
  it("defaults a logged-in feed without district to the viewer's district", async () => {
    const viewer = await registerTestUser(app);
    const other = await registerTestUser(app, { district: "Anantapur" });
    await setUserRole(String(viewer.user.id), "reporter");
    await setUserRole(String(other.user.id), "reporter");

    const localId = nanoid();
    const remoteId = nanoid();
    await query(
      `INSERT INTO posts
        (id, author_id, type, title, body, state, district, mandal, village, language, verified_local)
       VALUES
        ($1,$2,'general',$3,$4,'Andhra Pradesh','YSR Kadapa','Kadapa','Test Village','en',true),
        ($5,$6,'general',$7,$8,'Andhra Pradesh','Anantapur','Anantapur','Test Village','en',true)`,
      [
        localId,
        String(viewer.user.id),
        "Kadapa isolation post",
        "Visible in the home district.",
        remoteId,
        String(other.user.id),
        "Anantapur isolation post",
        "Should stay out of a Kadapa default feed.",
      ],
    );

    const unscoped = await request(app)
      .get("/api/posts?q=isolation%20post")
      .set(bearer(viewer.token));
    expect(unscoped.status).toBe(200);
    const unscopedIds = (unscoped.body.posts as Array<{ id?: string }>).map((p) =>
      String(p.id),
    );
    expect(unscopedIds).toContain(localId);
    expect(unscopedIds).not.toContain(remoteId);

    const nationwide = await request(app)
      .get("/api/posts?scope=all&q=isolation%20post")
      .set(bearer(viewer.token));
    expect(nationwide.status).toBe(200);
    const nationwideIds = (nationwide.body.posts as Array<{ id?: string }>).map((p) =>
      String(p.id),
    );
    expect(nationwideIds).toContain(localId);
    expect(nationwideIds).toContain(remoteId);

    const guest = await request(app).get("/api/posts");
    expect(guest.status).toBe(400);

    await query(`DELETE FROM posts WHERE id = ANY($1::text[])`, [[localId, remoteId]]);
  });

  it("lets a guest read a chosen district without private author fields", async () => {
    const author = await registerTestUser(app, { district: "Guntur" });
    await setUserRole(String(author.user.id), "reporter");
    const phone = `9${Date.now().toString().slice(-9)}`;
    await query(`UPDATE users SET phone = $2 WHERE id = $1`, [author.user.id, phone]);
    const postId = nanoid();
    await query(
      `INSERT INTO posts
        (id, author_id, type, title, body, state, district, mandal, village, language, verified_local)
       VALUES ($1,$2,'general','Guest browse post','Readable before sign-in.',
               'Andhra Pradesh','Guntur','Guntur','Test Village','en',true)`,
      [postId, String(author.user.id)],
    );

    const res = await request(app).get("/api/posts?district=Guntur&mode=latest&q=Guest%20browse");
    expect(res.status).toBe(200);
    const post = (res.body.posts as Array<Record<string, unknown>>).find((p) => p.id === postId);
    expect(post).toBeTruthy();
    const serialized = JSON.stringify(post);
    expect(serialized).not.toContain(phone);
    expect(serialized).not.toContain(String(author.user.email));
    expect(post?.likedByMe).toBeFalsy();

    const following = await request(app).get("/api/posts?district=Guntur&mode=following");
    expect(following.status).toBe(401);

    await query(`DELETE FROM posts WHERE id = $1`, [postId]);
  });
});
