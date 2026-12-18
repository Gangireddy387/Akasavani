import type { ChatConversation, ChatPerson } from "@/shared/services/api-client";
import { roleLabel } from "@/shared/utils/roles";

export function placeLine(person: ChatPerson) {
  return [person.location?.village || person.location?.mandal, person.location?.district]
    .filter(Boolean)
    .join(", ");
}

export function peerRole(person?: ChatPerson | null) {
  return roleLabel(person?.role);
}

export function chatPeer(c: ChatConversation, userId?: string | null) {
  if (c.type !== "direct" || !userId) return null;
  return c.members.find((m) => m.id !== userId) || null;
}