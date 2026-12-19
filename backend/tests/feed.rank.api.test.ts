import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("ranked feed, follows, and mix-in pages", () => {
  it("follows an author and uses that graph on For you and Following", async () => {
    const viewer = await registerTestUser(app);
    const followed = await registerTestUser(app);
    const stranger = await registerTestUser(app);
    await setUserRole(String(followed.user.id), "reporter");
    await setUserRole(String(stranger.user.id), "reporter");

    const followedPost = nanoid();
    const strangerPost = nanoid();
    const needle = `rankfollow-${nanoid()}`;
    await query(
      `INSERT INTO posts
        (id, author_id, type, title, body, state, district, mandal, village, language, verified_local, created_at)
       VALUES
        ($1,$2,'general',$3,'Older followed post','Andhra Pradesh','YSR Kadapa','Kadapa','Test Village','en',true, NOW() - INTERVAL '70 minutes'),
        ($4,$5,'general',$6,'Newer stranger post','Andhra Pradesh','YSR Kadapa','Kadapa','Other Village','en',true, NOW() + INTERVAL '3 minutes')`,
      [
        followedPost,
        String(followed.user.id),
        `${needle} followed village note`,
        strangerPost,
        String(stranger.user.id),
        `${needle} stranger just posted`,
      ],
    );

    const follow = await request(app)
      .post(`/api/follows/${followed.user.id}`)
      .set(bearer(viewer.token));
    expect(follow.status).toBe(201);
    expect(follow.body.following).toBe(true);

    const forYou = await request(app)
      .get(`/api/posts?district=YSR%20Kadapa&mode=forYou&limit=20&q=${encodeURIComponent(needle)}`)
      .set(bearer(viewer.token));
    expect(forYou.status).toBe(200);
    const forYouIds = (forYou.body.posts as Array<{ id: string }>).map((p) => p.id);
    expect(forYouIds).toContain(followedPost);
    expect(forYouIds).toContain(strangerPost);
    expect(forYouIds.indexOf(followedPost)).toBeLessThan(forYouIds.indexOf(strangerPost));
    const followedCard = (
      forYou.body.posts as Array<{ id: string; followedByMe?: boolean }>
    ).find((p) => p.id === followedPost);
    expect(followedCard?.followedByMe).toBe(true);

    const following = await request(app)
      .get(`/api/posts?district=YSR%20Kadapa&mode=following&limit=20&q=${encodeURIComponent(needle)}`)
      .set(bearer(viewer.token));
    expect(following.status).toBe(200);
    const followingIds = (following.body.posts as Array<{ id: string }>).map((p) => p.id);
    expect(followingIds).toContain(followedPost);
    expect(followingIds).not.toContain(strangerPost);

    const latest = await request(app)
      .get("/api/posts?district=YSR%20Kadapa&mode=latest&limit=20")
      .set(bearer(viewer.token));
    expect(latest.status).toBe(200);
    const latestIds = (latest.body.posts as Array<{ id: string }>).map((p) => p.id);
    expect(latestIds.indexOf(strangerPost)).toBeLessThan(latestIds.indexOf(followedPost));

    const unfollow = await request(app)
      .delete(`/api/follows/${followed.user.id}`)
      .set(bearer(viewer.token));
    expect(unfollow.status).toBe(200);
    expect(unfollow.body.following).toBe(false);

    await query(`DELETE FROM posts WHERE id = ANY($1::text[])`, [[followedPost, strangerPost]]);
  });

  it("keeps leftover jobs on later latest pages", async () => {
    const author = await registerTestUser(app);
    await setUserRole(String(author.user.id), "reporter");
    const postId = nanoid();
    const jobIds = Array.from({ length: 10 }, () => nanoid());

    await query(
      `INSERT INTO posts
        (id, author_id, type, title, body, state, district, mandal, village, language, verified_local)
       VALUES ($1,$2,'general','Mixin page post','Body','Andhra Pradesh','YSR Kadapa','Kadapa','Test Village','en',true)`,
      [postId, String(author.user.id)],
    );
    for (let i = 0; i < jobIds.length; i += 1) {
      await query(
        `INSERT INTO jobs
          (id, title, company, description, status, state, district, mandal, village, posted_by, created_at)
         VALUES ($1,$2,'Kadapa Mills','Helper','approved','Andhra Pradesh','YSR Kadapa','Kadapa','Test Village',$3, NOW() - ($4 || ' minutes')::interval)`,
        [jobIds[i], `Mixin job ${i + 1}`, String(author.user.id), String(-120 + i)],
      );
    }

    const first = await request(app)
      .get("/api/posts?district=YSR%20Kadapa&mode=latest&limit=20")
      .set(bearer(author.token));
    expect(first.status).toBe(200);
    const firstJobIds = (first.body.posts as Array<{ id: string }>)
      .map((p) => p.id)
      .filter((id) => id.startsWith("job:"));
    expect(firstJobIds.length).toBeGreaterThanOrEqual(8);
    expect(first.body.hasMore).toBe(true);
    expect(first.body.nextCursor).toBeTruthy();

    const second = await request(app)
      .get(
        `/api/posts?district=YSR%20Kadapa&mode=latest&limit=20&cursor=${encodeURIComponent(String(first.body.nextCursor))}`,
      )
      .set(bearer(author.token));
    expect(second.status).toBe(200);
    const secondIds = (second.body.posts as Array<{ id: string }>).map((p) => p.id);
    const leftover = jobIds
      .map((id) => `job:${id}`)
      .filter((id) => !firstJobIds.includes(id));
    expect(leftover.length).toBeGreaterThan(0);
    expect(leftover.some((id) => secondIds.includes(id))).toBe(true);

    await query(`DELETE FROM posts WHERE id = $1`, [postId]);
    await query(`DELETE FROM jobs WHERE id = ANY($1::text[])`, [jobIds]);
  });
});
