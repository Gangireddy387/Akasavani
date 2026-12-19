import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { canRelayChatCall } from "../src/shared/realtime/chatCallAuth.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("canRelayChatCall", () => {
  it("allows only conversation members and blocks arbitrary user targeting", async () => {
    const a = await registerTestUser(app);
    const b = await registerTestUser(app);
    const stranger = await registerTestUser(app);
    const aId = String(a.user.id);
    const bId = String(b.user.id);
    const cId = String(stranger.user.id);
    const conversationId = nanoid();

    await query(
      `INSERT INTO conversations (id, type, title, created_by) VALUES ($1,'direct',NULL,$2)`,
      [conversationId, aId],
    );
    await query(
      `INSERT INTO conversation_members (conversation_id, user_id) VALUES ($1,$2), ($1,$3)`,
      [conversationId, aId, bId],
    );

    expect(
      await canRelayChatCall({
        fromUserId: aId,
        toUserId: bId,
        conversationId,
        action: "invite",
      }),
    ).toBe(true);

    expect(
      await canRelayChatCall({
        fromUserId: aId,
        toUserId: cId,
        conversationId,
        action: "invite",
      }),
    ).toBe(false);

    expect(
      await canRelayChatCall({
        fromUserId: cId,
        toUserId: bId,
        conversationId,
        action: "invite",
      }),
    ).toBe(false);

    expect(
      await canRelayChatCall({
        fromUserId: aId,
        toUserId: bId,
        conversationId: "",
        action: "invite",
      }),
    ).toBe(false);

    expect(
      await canRelayChatCall({
        fromUserId: aId,
        toUserId: bId,
        conversationId,
        action: "spoof",
      }),
    ).toBe(false);

    await query(`INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1,$2)`, [
      bId,
      aId,
    ]);
    expect(
      await canRelayChatCall({
        fromUserId: aId,
        toUserId: bId,
        conversationId,
        action: "invite",
      }),
    ).toBe(false);

    await query(`DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2`, [
      bId,
      aId,
    ]);
    await query(`DELETE FROM conversations WHERE id = $1`, [conversationId]);
  });
});
