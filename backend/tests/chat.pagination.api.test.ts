import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("chat message pagination", () => {
  it("returns the newest page and an older cursor page", async () => {
    const a = await registerTestUser(app);
    const b = await registerTestUser(app);
    const conversationId = nanoid();
    await query(
      `INSERT INTO conversations (id, type, title, created_by) VALUES ($1,'direct',NULL,$2)`,
      [conversationId, String(a.user.id)],
    );
    await query(
      `INSERT INTO conversation_members (conversation_id, user_id) VALUES ($1,$2), ($1,$3)`,
      [conversationId, String(a.user.id), String(b.user.id)],
    );

    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const id = nanoid();
      ids.push(id);
      await query(
        `INSERT INTO messages (id, conversation_id, sender_id, body, created_at)
         VALUES ($1,$2,$3,$4,NOW() + ($5 || ' seconds')::interval)`,
        [id, conversationId, String(a.user.id), `page-${i}`, String(i)],
      );
    }

    const first = await request(app)
      .get(`/api/chat/conversations/${conversationId}/messages?limit=2`)
      .set(bearer(a.token));
    expect(first.status).toBe(200);
    expect(first.body.messages).toHaveLength(2);
    expect(first.body.hasMore).toBe(true);
    expect(first.body.nextCursor).toBeTruthy();
    expect(first.body.messages.map((m: { body: string }) => m.body)).toEqual([
      "page-1",
      "page-2",
    ]);

    const older = await request(app)
      .get(
        `/api/chat/conversations/${conversationId}/messages?limit=2&cursor=${encodeURIComponent(
          String(first.body.nextCursor),
        )}`,
      )
      .set(bearer(a.token));
    expect(older.status).toBe(200);
    expect(older.body.messages.map((m: { body: string }) => m.body)).toEqual(["page-0"]);
    expect(older.body.hasMore).toBe(false);

    await query(`DELETE FROM conversations WHERE id = $1`, [conversationId]);
  });
});
