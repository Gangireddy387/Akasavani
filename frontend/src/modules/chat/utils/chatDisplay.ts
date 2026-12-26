import type { ChatConversation, ChatPerson } from "@/shared/services/api-client";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

export function placeLine(person: ChatPerson) {
  return [person.location?.village || person.location?.mandal, person.location?.district]
    .filter(Boolean)
    .join(", ");
}

export function peerRole(person: ChatPerson | null | undefined, locale: Locale) {
  switch (person?.role) {
    case "super_admin":
      return t(locale, "roleSuperAdmin");
    case "admin":
      return t(locale, "roleAdmin");
    case "reporter":
      return t(locale, "roleReporter");
    case "politician":
      return t(locale, "rolePolitician");
    default:
      return t(locale, "roleCitizen");
  }
}

export function chatPeer(c: ChatConversation, userId?: string | null) {
  if (c.type !== "direct" || !userId) return null;
  return c.members.find((m) => m.id !== userId) || null;
}

export function chatTitle(c: ChatConversation, userId?: string | null) {
  if (c.type !== "direct") return c.title;
  return chatPeer(c, userId)?.name || c.title;
}
