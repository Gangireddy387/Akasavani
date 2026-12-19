import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { canAccessLivePost, canHostLivePost } from "../src/shared/realtime/liveAuth.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("canHostLivePost", () => {
  it("allows only the live post author while the session is on air", async () => {
    const host = await registerTestUser(app);
    const stranger = await registerTestUser(app);
    await setUserRole(String(host.user.id), "reporter");

    const postId = nanoid();
    await query(
      `INSERT INTO posts
        (id, author_id, type, title, body, state, district, mandal, village, language, verified_local)
       VALUES ($1,$2,'live',$3,$4,$5,$6,$7,$8,'en',true)`,
      [
        postId,
        String(host.user.id),
        "Vitest live",
        "On air from the test district.",
        String(host.user.state || "Andhra Pradesh"),
        String(host.user.district || "YSR Kadapa"),
        String(host.user.mandal || "Kadapa"),
        String(host.user.village || "Test Village"),
      ],
    );

    expect(await canHostLivePost(String(host.user.id), postId)).toBe(true);
    expect(await canHostLivePost(String(stranger.user.id), postId)).toBe(false);

    await query(`UPDATE posts SET type = 'general' WHERE id = $1`, [postId]);
    expect(await canHostLivePost(String(host.user.id), postId)).toBe(false);

    await query(`UPDATE posts SET type = 'live', live_ended = TRUE WHERE id = $1`, [
      postId,
    ]);
    expect(await canHostLivePost(String(host.user.id), postId)).toBe(false);

    await query(`DELETE FROM posts WHERE id = $1`, [postId]);
  });

  it("lets viewers access an on-air public live and hides circle lives from outsiders", async () => {
    const host = await registerTestUser(app);
    const member = await registerTestUser(app);
    const outsider = await registerTestUser(app);
    await setUserRole(String(host.user.id), "reporter");

    const circleId = nanoid();
    await query(
      `INSERT INTO circles (id, name, description, category, verified, region)
       VALUES ($1,'Vitest live circle','Circle live','news',false,'YSR Kadapa')`,
      [circleId],
    );
    await query(`INSERT INTO user_circles (user_id, circle_id) VALUES ($1,$2), ($3,$2)`, [
      String(host.user.id),
      circleId,
      String(member.user.id),
    ]);

    const publicId = nanoid();
    const circlePostId = nanoid();
    const insert = `INSERT INTO posts
        (id, author_id, circle_id, type, title, body, state, district, mandal, village, language, verified_local)
       VALUES ($1,$2,$3,'live',$4,$5,$6,$7,$8,$9,'en',true)`;
    const loc = [
      String(host.user.state || "Andhra Pradesh"),
      String(host.user.district || "YSR Kadapa"),
      String(host.user.mandal || "Kadapa"),
      String(host.user.village || "Test Village"),
    ];
    await query(insert, [
      publicId,
      String(host.user.id),
      null,
      "Public live",
      "On air.",
      ...loc,
    ]);
    await query(insert, [
      circlePostId,
      String(host.user.id),
      circleId,
      "Circle live",
      "Members only.",
      ...loc,
    ]);

    expect(await canAccessLivePost(String(outsider.user.id), publicId)).toBe(true);
    expect(await canAccessLivePost(String(member.user.id), circlePostId)).toBe(true);
    expect(await canAccessLivePost(String(outsider.user.id), circlePostId)).toBe(false);

    await query(`UPDATE posts SET hidden = TRUE WHERE id = $1`, [publicId]);
    expect(await canAccessLivePost(String(outsider.user.id), publicId)).toBe(false);

    await query(`DELETE FROM posts WHERE id = ANY($1::text[])`, [[publicId, circlePostId]]);
    await query(`DELETE FROM circles WHERE id = $1`, [circleId]);
  });
});
