import type { Dispatch, SetStateAction } from "react";
import type { ChatConversation, ChatMessage } from "@/shared/services/api-client";
import { IconMoreVert } from "@/shared/components/NavIcons";
import { resolveMediaUrl as assetUrl } from "@/shared/utils/mediaUrl";
import type { AttachPreviewState } from "./ChatAttachmentPreview";

type Props = {
  messages: ChatMessage[];
  active: ChatConversation;
  userId?: string | null;
  msgMenuId: string | null;
  setMsgMenuId: Dispatch<SetStateAction<string | null>>;
  deletingMsgId: string | null;
  openingViewOnceId: string | null;
  onDeleteMessage: (messageId: string, scope: "me" | "everyone") => void;
  onOpenViewOnce: (m: ChatMessage) => void;
  onAttachPreview: (preview: AttachPreviewState) => void;
};

export function ChatMessageList({
  messages,
  active,
  userId,
  msgMenuId,
  setMsgMenuId,
  deletingMsgId,
  openingViewOnceId,
  onDeleteMessage,
  onOpenViewOnce,
  onAttachPreview,
}: Props) {
  return (
    <>
      {messages.map((m) => {
        const mine = m.senderId === userId;
        const href = assetUrl(m.attachmentUrl);
        if (m.attachmentKind === "call") {
          const missed = m.attachmentName !== "ended";
          return (
            <div
              key={m.id}
              className={`chat-call-history ${missed ? "is-missed" : "is-ended"}`}
            >
              <span className="chat-call-history-icon" aria-hidden>
                {missed ? "📞" : "📹"}
              </span>
              <span className="chat-call-history-text">
                {missed ? "Missed video call" : "Video call"}
              </span>
              <time>
                {new Date(m.createdAt).toLocaleTimeString(undefined, {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </div>
          );
        }
        return (
          <div
            key={m.id}
            className={`chat-bubble ${mine ? "is-mine" : ""} ${
              m.deletedForEveryone ? "is-deleted" : ""
            }`}
          >
            {!m.deletedForEveryone && (
              <div className="chat-msg-menu-wrap">
                <button
                  type="button"
                  className="chat-msg-menu-btn"
                  aria-label="Message options"
                  aria-expanded={msgMenuId === m.id}
                  onClick={() => setMsgMenuId((id) => (id === m.id ? null : m.id))}
                >
                  <IconMoreVert size={16} />
                </button>
                {msgMenuId === m.id && (
                  <>
                    <button
                      type="button"
                      className="chat-menu-backdrop"
                      aria-label="Close menu"
                      onClick={() => setMsgMenuId(null)}
                    />
                    <div className={`chat-msg-menu ${mine ? "is-mine" : ""}`} role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        disabled={deletingMsgId === m.id}
                        onClick={() => void onDeleteMessage(m.id, "me")}
                      >
                        Delete for me
                      </button>
                      {mine && (
                        <button
                          type="button"
                          role="menuitem"
                          className="is-danger"
                          disabled={deletingMsgId === m.id}
                          onClick={() => void onDeleteMessage(m.id, "everyone")}
                        >
                          Delete for everyone
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            {!mine && active.type === "group" && !m.deletedForEveryone && (
              <span className="chat-bubble-name">{m.senderName}</span>
            )}
            {m.deletedForEveryone ? (
              <p className="chat-deleted-text">This message was deleted</p>
            ) : m.viewOnce ? (
              <>
                <button
                  type="button"
                  className={`chat-view-once-card ${
                    m.viewOnceOpened ? "is-opened" : ""
                  } ${m.attachmentKind === "video" ? "is-video" : "is-photo"}`}
                  disabled={
                    Boolean(m.viewOnceOpened && m.senderId !== userId) ||
                    openingViewOnceId === m.id
                  }
                  onClick={() => void onOpenViewOnce(m)}
                >
                  <span className="chat-view-once-badge" aria-hidden>
                    ①
                  </span>
                  <strong>
                    {m.viewOnceOpened
                      ? "Opened"
                      : m.attachmentKind === "video"
                        ? "View once video"
                        : "View once photo"}
                  </strong>
                  <em>
                    {m.viewOnceOpened
                      ? mine
                        ? "They opened it"
                        : "Already viewed"
                      : openingViewOnceId === m.id
                        ? "Opening…"
                        : "Tap to open"}
                  </em>
                </button>
                {m.body ? <p>{m.body}</p> : null}
              </>
            ) : (
              <>
                {m.attachmentKind === "image" && href && (
                  <button
                    type="button"
                    className="chat-attach-media"
                    onClick={() =>
                      onAttachPreview({
                        url: href,
                        name: m.attachmentName || "Photo",
                        kind: "image",
                        mime: m.attachmentMime,
                      })
                    }
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={href} alt={m.attachmentName || "Photo"} />
                  </button>
                )}
                {m.attachmentKind === "video" && href && (
                  <button
                    type="button"
                    className="chat-attach-media chat-attach-video-btn"
                    onClick={() =>
                      onAttachPreview({
                        url: href,
                        name: m.attachmentName || "Video",
                        kind: "video",
                        mime: m.attachmentMime,
                      })
                    }
                  >
                    <video src={href} playsInline muted preload="metadata" />
                    <span className="chat-attach-play" aria-hidden>
                      ▶
                    </span>
                  </button>
                )}
                {m.attachmentKind === "file" &&
                  href &&
                  (m.attachmentMime || "").startsWith("audio/") && (
                    <audio className="chat-voice-player" controls preload="metadata" src={href}>
                      Voice note
                    </audio>
                  )}
                {m.attachmentKind === "file" &&
                  href &&
                  !(m.attachmentMime || "").startsWith("audio/") && (
                    <button
                      type="button"
                      className="chat-attach-file"
                      onClick={() =>
                        onAttachPreview({
                          url: href,
                          name: m.attachmentName || "File",
                          kind: "file",
                          mime: m.attachmentMime,
                        })
                      }
                    >
                      <span aria-hidden>📎</span>
                      <span>{m.attachmentName || "Open file"}</span>
                    </button>
                  )}
                {m.body ? <p>{m.body}</p> : null}
              </>
            )}
            <span className="chat-bubble-meta">
              <time>
                {new Date(m.createdAt).toLocaleTimeString(undefined, {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
              {mine && !m.deletedForEveryone && (
                <span
                  className={`chat-ticks ${
                    m.status === "read"
                      ? "is-read"
                      : m.status === "delivered"
                        ? "is-delivered"
                        : "is-sent"
                  }`}
                  aria-label={
                    m.status === "read"
                      ? "Read"
                      : m.status === "delivered"
                        ? "Delivered"
                        : "Sent"
                  }
                  title={
                    m.status === "read"
                      ? "Read"
                      : m.status === "delivered"
                        ? "Delivered"
                        : "Sent"
                  }
                >
                  {m.status === "sent" ? "✓" : "✓✓"}
                </span>
              )}
            </span>
          </div>
        );
      })}
    </>
  );
}