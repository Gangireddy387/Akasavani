import { query } from "../database/postgres.js";
import { isBlockedEitherWay } from "../safety/blocks.js";

const CALL_ACTIONS = new Set([
  "invite",
  "accept",
  "reject",
  "cancel",
  "end",
  "offer",
  "answer",
  "ice",
]);

/** True when both users share the conversation and may exchange 1:1 call signaling. */
export async function canRelayChatCall(opts: {
  fromUserId: string;
  toUserId: string;
  conversationId: string;
  action: string;
}): Promise<boolean> {
  const fromUserId = String(opts.fromUserId || "").trim();
  const toUserId = String(opts.toUserId || "").trim();
  const conversationId = String(opts.conversationId || "").trim();
  const action = String(opts.action || "").trim();
  if (!fromUserId || !toUserId || !conversationId || fromUserId === toUserId) {
    return false;
  }
  if (!CALL_ACTIONS.has(action)) return false;

  const members = await query<{ user_id: string; type: string }>(
    `SELECT m.user_id, c.type
     FROM conversation_members m
     JOIN conversations c ON c.id = m.conversation_id
     WHERE m.conversation_id = $1`,
    [conversationId],
  );
  if (!members.rowCount) return false;

  const ids = new Set(members.rows.map((r) => String(r.user_id)));
  if (!ids.has(fromUserId) || !ids.has(toUserId)) return false;

  const type = String(members.rows[0]?.type || "direct");
  if (type === "direct" && ids.size !== 2) return false;

  if (await isBlockedEitherWay(fromUserId, toUserId)) return false;
  return true;
}
