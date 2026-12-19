import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("chat group admin", () => {
  it("lets the creator rename, add, and remove members", async () => {
    const admin = await registerTestUser(app, { name: "Group Admin" });
    const member = await registerTestUser(app, { name: "Group Member" });
    const extra = await registerTestUser(app, { name: "Group Extra" });

    const created = await request(app)
      .post("/api/chat/conversations/group")
      .set(bearer(admin.token))
      .send({
        title: "Market friends",
        memberIds: [String(member.user.id)],
      });
    expect(created.status).toBe(201);
    const conversationId = String(created.body.conversation.id);
    expect(created.body.conversation.createdBy).toBe(String(admin.user.id));

    const renamed = await request(app)
      .patch(`/api/chat/conversations/${conversationId}`)
      .set(bearer(admin.token))
      .send({ title: "Village market" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.conversation.title).toBe("Village market");

    const memberRename = await request(app)
      .patch(`/api/chat/conversations/${conversationId}`)
      .set(bearer(member.token))
      .send({ title: "Hijack" });
    expect(memberRename.status).toBe(403);

    const added = await request(app)
      .post(`/api/chat/conversations/${conversationId}/members`)
      .set(bearer(admin.token))
      .send({ memberIds: [String(extra.user.id)] });
    expect(added.status).toBe(200);
    expect(added.body.conversation.members).toHaveLength(3);

    const memberAdd = await request(app)
      .post(`/api/chat/conversations/${conversationId}/members`)
      .set(bearer(member.token))
      .send({ memberIds: [String(extra.user.id)] });
    expect(memberAdd.status).toBe(403);

    const removed = await request(app)
      .delete(`/api/chat/conversations/${conversationId}/members/${String(extra.user.id)}`)
      .set(bearer(admin.token));
    expect(removed.status).toBe(200);
    expect(removed.body.conversation.members).toHaveLength(2);

    const extraRead = await request(app)
      .get(`/api/chat/conversations/${conversationId}`)
      .set(bearer(extra.token));
    expect(extraRead.status).toBe(403);

    await query(`DELETE FROM conversations WHERE id = $1`, [conversationId]);
  });

  it("lets a member leave and transfers admin if the creator leaves", async () => {
    const admin = await registerTestUser(app, { name: "Leave Admin" });
    const member = await registerTestUser(app, { name: "Leave Member" });

    const created = await request(app)
      .post("/api/chat/conversations/group")
      .set(bearer(admin.token))
      .send({
        title: "Leave test",
        memberIds: [String(member.user.id)],
      });
    expect(created.status).toBe(201);
    const conversationId = String(created.body.conversation.id);

    const memberKickAdmin = await request(app)
      .delete(`/api/chat/conversations/${conversationId}/members/${String(admin.user.id)}`)
      .set(bearer(member.token));
    expect(memberKickAdmin.status).toBe(403);

    const left = await request(app)
      .delete(`/api/chat/conversations/${conversationId}/members/${String(admin.user.id)}`)
      .set(bearer(admin.token));
    expect(left.status).toBe(200);
    expect(left.body.left).toBe(true);

    const remaining = await request(app)
      .get(`/api/chat/conversations/${conversationId}`)
      .set(bearer(member.token));
    expect(remaining.status).toBe(200);
    expect(remaining.body.conversation.createdBy).toBe(String(member.user.id));
    expect(remaining.body.conversation.members).toHaveLength(1);

    await query(`DELETE FROM conversations WHERE id = $1`, [conversationId]);
  });
});
