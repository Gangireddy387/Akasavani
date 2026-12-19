import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

async function pagedIds(
  path: string,
  key: string,
  token: string | null,
  limit = 2,
) {
  const sep = path.includes("?") ? "&" : "?";
  const firstReq = request(app).get(`${path}${sep}limit=${limit}`);
  if (token) firstReq.set(bearer(token));
  const first = await firstReq;
  expect(first.status).toBe(200);
  expect(first.body[key]).toHaveLength(limit);
  expect(first.body.hasMore).toBe(true);
  expect(first.body.nextCursor).toBeTruthy();
  const olderReq = request(app).get(
    `${path}${sep}limit=${limit}&cursor=${encodeURIComponent(String(first.body.nextCursor))}`,
  );
  if (token) olderReq.set(bearer(token));
  const older = await olderReq;
  expect(older.status).toBe(200);
  const firstIds = (first.body[key] as Array<{ id: string }>).map((row) => row.id);
  const olderIds = (older.body[key] as Array<{ id: string }>).map((row) => row.id);
  expect(olderIds.length).toBeGreaterThan(0);
  expect(olderIds.some((id) => firstIds.includes(id))).toBe(false);
  return { firstIds, olderIds };
}

describe.skipIf(!dbUp)("inbox and admin pagination", () => {
  it("pages circles, circle posts, people, inbox, and admin users", async () => {
    const stamp = nanoid(6);
    const owner = await registerTestUser(app);
    const member = await registerTestUser(app, { name: `Gap3 Person ${stamp} A` });
    const peerB = await registerTestUser(app, { name: `Gap3 Person ${stamp} B` });
    const peerC = await registerTestUser(app, { name: `Gap3 Person ${stamp} C` });
    const admin = await registerTestUser(app, { name: `Gap3 Admin ${stamp}` });
    await setUserRole(String(owner.user.id), "reporter");
    await setUserRole(String(admin.user.id), "admin");

    const circleIds: string[] = [];
    const postIds: string[] = [];
    const conversationIds: string[] = [];

    try {
      for (let i = 0; i < 3; i += 1) {
        const created = await request(app)
          .post("/api/circles")
          .set(bearer(owner.token))
          .send({
            name: `Gap3 Circle ${stamp} ${i}`,
            description: "Pagination test circle for local members.",
            category: "community",
          });
        expect(created.status).toBe(201);
        circleIds.push(String(created.body.circle.id));
      }

      const join = await request(app)
        .post(`/api/circles/${circleIds[0]}/join`)
        .set(bearer(member.token));
      expect(join.status).toBe(200);

      const circlePage = await pagedIds(
        `/api/circles?district=${encodeURIComponent("YSR Kadapa")}&q=${encodeURIComponent(`Gap3 Circle ${stamp}`)}`,
        "circles",
        owner.token,
      );
      expect([...circlePage.firstIds, ...circlePage.olderIds].sort()).toEqual(
        [...circleIds].sort(),
      );

      const joined = await request(app)
        .get(
          `/api/circles?district=${encodeURIComponent("YSR Kadapa")}&joined=1&q=${encodeURIComponent(`Gap3 Circle ${stamp}`)}`,
        )
        .set(bearer(member.token));
      expect(joined.status).toBe(200);
      expect(joined.body.circles.map((c: { id: string }) => c.id)).toEqual([circleIds[0]]);

      for (let i = 0; i < 3; i += 1) {
        const posted = await request(app)
          .post("/api/posts")
          .set(bearer(owner.token))
          .send({
            title: `Gap3 update ${stamp} ${i}`,
            body: "Circle bulletin for pagination.",
            type: "general",
            circleId: circleIds[0],
          });
        expect(posted.status).toBe(201);
        postIds.push(String(posted.body.post.id));
      }
      await pagedIds(`/api/circles/${circleIds[0]}/posts`, "posts", owner.token);

      const people = await pagedIds(
        `/api/chat/people?q=${encodeURIComponent(`Gap3 Person ${stamp}`)}`,
        "people",
        owner.token,
      );
      expect(people.firstIds.length + people.olderIds.length).toBe(3);

      for (let i = 0; i < 3; i += 1) {
        const group = await request(app)
          .post("/api/chat/conversations/group")
          .set(bearer(owner.token))
          .send({
            title: `Gap3 Chat ${stamp} ${i}`,
            memberIds: [String(member.user.id)],
          });
        expect(group.status).toBe(201);
        conversationIds.push(String(group.body.conversation.id));
      }
      const inbox = await pagedIds(
        `/api/chat/conversations?q=${encodeURIComponent(`Gap3 Chat ${stamp}`)}`,
        "conversations",
        owner.token,
      );
      expect([...inbox.firstIds, ...inbox.olderIds].sort()).toEqual(
        [...conversationIds].sort(),
      );

      const one = await request(app)
        .get(`/api/chat/conversations/${conversationIds[0]}`)
        .set(bearer(owner.token));
      expect(one.status).toBe(200);
      expect(one.body.conversation?.id).toBe(conversationIds[0]);

      const users = await pagedIds(
        `/api/admin/users?q=${encodeURIComponent(stamp)}`,
        "users",
        admin.token,
      );
      expect(users.firstIds.length).toBe(2);
    } finally {
      if (postIds.length) {
        await query(`DELETE FROM posts WHERE id = ANY($1::text[])`, [postIds]);
      }
      if (circleIds.length) {
        await query(`DELETE FROM user_circles WHERE circle_id = ANY($1::text[])`, [
          circleIds,
        ]);
        await query(`DELETE FROM circles WHERE id = ANY($1::text[])`, [circleIds]);
      }
      if (conversationIds.length) {
        await query(`DELETE FROM conversations WHERE id = ANY($1::text[])`, [
          conversationIds,
        ]);
      }
      const leftoverIds = [
        owner.user.id,
        member.user.id,
        peerB.user.id,
        peerC.user.id,
        admin.user.id,
      ].map(String);
      await query(`DELETE FROM users WHERE id = ANY($1::text[])`, [leftoverIds]);
    }
  });
});
