import type { ChatConversation, ChatMessage } from "@/shared/services/api-client";

export function previewLine(msg?: ChatMessage | ChatConversation["lastMessage"] | null) {
  if (!msg) return "No messages yet";
  if ("deletedForEveryone" in msg && msg.deletedForEveryone) {
    return "This message was deleted";
  }
  if ("attachmentKind" in msg && msg.attachmentKind === "call") {
    return msg.attachmentName === "ended" ? "📹 Video call" : "📞 Missed video call";
  }
  if ("viewOnce" in msg && msg.viewOnce) {
    if (msg.viewOnceOpened) return "Opened";
    return msg.attachmentKind === "video" ? "🎥 View once video" : "📷 View once photo";
  }
  if ("attachmentKind" in msg && msg.attachmentKind && !msg.body?.trim()) {
    if (msg.attachmentKind === "image") return "📷 Photo";
    if (msg.attachmentKind === "video") return "🎥 Video";
    return `📎 ${msg.attachmentName || "File"}`;
  }
  return msg.body || "No messages yet";
}