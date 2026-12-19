import type { ChatConversation, ChatMessage } from "@/shared/services/api-client";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

export function previewLine(
  locale: Locale,
  msg?: ChatMessage | ChatConversation["lastMessage"] | null,
) {
  if (!msg) return t(locale, "noMessagesYet");
  if ("deletedForEveryone" in msg && msg.deletedForEveryone) {
    return t(locale, "messageDeleted");
  }
  if ("attachmentKind" in msg && msg.attachmentKind === "call") {
    return msg.attachmentName === "ended"
      ? `📹 ${t(locale, "videoCall")}`
      : `📞 ${t(locale, "missedVideoCall")}`;
  }
  if ("viewOnce" in msg && msg.viewOnce) {
    if (msg.viewOnceOpened) return t(locale, "opened");
    return msg.attachmentKind === "video"
      ? `🎥 ${t(locale, "viewOnceVideo")}`
      : `📷 ${t(locale, "viewOncePhoto")}`;
  }
  if ("attachmentKind" in msg && msg.attachmentKind && !msg.body?.trim()) {
    if (msg.attachmentKind === "image") return `📷 ${t(locale, "photo")}`;
    if (msg.attachmentKind === "video") return `🎥 ${t(locale, "video")}`;
    return `📎 ${msg.attachmentName || t(locale, "file")}`;
  }
  return msg.body || t(locale, "noMessagesYet");
}
