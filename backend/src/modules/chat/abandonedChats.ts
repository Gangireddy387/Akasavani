import { query } from "../../shared/database/postgres.js";
import { emitChatConversation } from "../../shared/realtime/socket.js";

/** Direct chats need both people. A deleted account must not leave a sendable thread. */
export async function purgeAbandonedDirectChats() {
  await query(`
    DELETE FROM conversations c
    WHERE c.type = 'direct'
      AND (
        SELECT COUNT(*) FROM conversation_members m WHERE m.conversation_id = c.id
      ) < 2
  `);
}

export async function closeDirectChatsForUser(userId: string) {
  const peers = await query<{ id: string; user_id: string }>(
    `SELECT c.id, peer.user_id
     FROM conversations c
     JOIN conversation_members mine
       ON mine.conversation_id = c.id AND mine.user_id = $1
     JOIN conversation_members peer
       ON peer.conversation_id = c.id AND peer.user_id <> $1
     WHERE c.type = 'direct'`,
    [userId],
  );
  const conversationIds = [...new Set(peers.rows.map((row) => String(row.id)))];
  if (conversationIds.length) {
    await query(`DELETE FROM conversations WHERE id = ANY($1::text[])`, [conversationIds]);
  }
  const now = new Date().toISOString();
  for (const row of peers.rows) {
    emitChatConversation({
      memberIds: [String(row.user_id)],
      conversation: {
        id: String(row.id),
        type: "direct",
        title: "",
        createdBy: null,
        createdAt: now,
        updatedAt: now,
        members: [],
        unreadCount: 0,
        lastMessage: null,
      },
    });
  }
  await purgeAbandonedDirectChats();
}

export async function directChatIsOpen(conversationId: string, viewerId: string) {
  const conv = await query<{ type: string }>(`SELECT type FROM conversations WHERE id = $1`, [
    conversationId,
  ]);
  if (!conv.rowCount) return false;
  if (String(conv.rows[0].type) !== "direct") return true;
  const peer = await query(
    `SELECT 1 FROM conversation_members
     WHERE conversation_id = $1 AND user_id <> $2
     LIMIT 1`,
    [conversationId, viewerId],
  );
  return Boolean(peer.rowCount);
}
