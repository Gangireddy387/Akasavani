import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("chat after account deletion", () => {
  it("closes the direct chat so the remaining person cannot keep messaging", async () => {
    const keeper = await registerTestUser(app, { name: "Chat Keeper" });
    const gone = await registerTestUser(app, { name: "Chat Gone" });
    const conversationId = nanoid();
    await query(
      `INSERT INTO conversations (id, type, title, created_by) VALUES ($1,'direct',NULL,$2)`,
      [conversationId, String(keeper.user.id)],
    );
    await query(
      `INSERT INTO conversation_members (conversation_id, user_id) VALUES ($1,$2), ($1,$3)`,
      [conversationId, String(keeper.user.id), String(gone.user.id)],
    );

    const sent = await request(app)
      .post(`/api/chat/conversations/${conversationId}/messages`)
      .set(bearer(keeper.token))
      .send({ body: "before delete" });
    expect(sent.status).toBe(201);

    const removed = await request(app)
      .delete("/api/auth/me")
      .set(bearer(gone.token))
      .send({ password: "testpass123", confirm: "DELETE" });
    expect(removed.status).toBe(200);

    const inbox = await request(app)
      .get("/api/chat/conversations")
      .set(bearer(keeper.token));
    expect(inbox.status).toBe(200);
    expect(
      (inbox.body.conversations as { id: string }[]).some((c) => c.id === conversationId),
    ).toBe(false);

    const again = await request(app)
      .post(`/api/chat/conversations/${conversationId}/messages`)
      .set(bearer(keeper.token))
      .send({ body: "after delete" });
    expect([403, 404]).toContain(again.status);

    const leftover = await query(`SELECT id FROM conversations WHERE id = $1`, [conversationId]);
    expect(leftover.rowCount).toBe(0);

    await query(`DELETE FROM users WHERE id = $1`, [String(keeper.user.id)]);
  });
});
