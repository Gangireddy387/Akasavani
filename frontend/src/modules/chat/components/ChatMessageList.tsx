import type { Dispatch, SetStateAction } from "react";
import type { ChatConversation, ChatMessage } from "@/shared/services/api-client";
import { IconMoreVert } from "@/shared/components/NavIcons";
import { resolveMediaUrl as assetUrl } from "@/shared/utils/mediaUrl";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import type { AttachPreviewState } from "./ChatAttachmentPreview";

type Props = {
  locale: Locale;
  messages: ChatMessage[];
  active: ChatConversation;
  userId?: string | null;
  msgMenuId: string | null;
  setMsgMenuId: Dispatch<SetStateAction<string | null>>;
  deletingMsgId: string | null;
  openingViewOnceId: string | null;
  onDeleteMessage: (messageId: string, scope: "me" | "everyone") => void;
  onReportMessage: (messageId: string) => void;
  onOpenViewOnce: (m: ChatMessage) => void;
  onAttachPreview: (preview: AttachPreviewState) => void;
};

export function ChatMessageList({
  locale,
  messages,
  active,
  userId,
  msgMenuId,
  setMsgMenuId,
  deletingMsgId,
  openingViewOnceId,
  onDeleteMessage,
  onReportMessage,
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
                {missed ? t(locale, "missedVideoCall") : t(locale, "videoCall")}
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
                  aria-label={t(locale, "messageOptions")}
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
                      aria-label={t(locale, "closeMenu")}
                      onClick={() => setMsgMenuId(null)}
                    />
                    <div className={`chat-msg-menu ${mine ? "is-mine" : ""}`} role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        disabled={deletingMsgId === m.id}
                        onClick={() => void onDeleteMessage(m.id, "me")}
                      >
                        {t(locale, "deleteForMe")}
                      </button>
                      {mine && (
                        <button
                          type="button"
                          role="menuitem"
                          className="is-danger"
                          disabled={deletingMsgId === m.id}
                          onClick={() => void onDeleteMessage(m.id, "everyone")}
                        >
                          {t(locale, "deleteForEveryone")}
                        </button>
                      )}
                      {!mine && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => onReportMessage(m.id)}
                        >
                          {t(locale, "reportMessage")}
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
              <p className="chat-deleted-text">{t(locale, "messageDeleted")}</p>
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
                      ? t(locale, "opened")
                      : m.attachmentKind === "video"
                        ? t(locale, "viewOnceVideo")
                        : t(locale, "viewOncePhoto")}
                  </strong>
                  <em>
                    {m.viewOnceOpened
                      ? mine
                        ? t(locale, "theyOpenedIt")
                        : t(locale, "alreadyViewed")
                      : openingViewOnceId === m.id
                        ? t(locale, "opening")
                        : t(locale, "tapToOpen")}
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
                        name: m.attachmentName || t(locale, "photo"),
                        kind: "image",
                        mime: m.attachmentMime,
                      })
                    }
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={href} alt={m.attachmentName || t(locale, "photo")} />
                  </button>
                )}
                {m.attachmentKind === "video" && href && (
                  <button
                    type="button"
                    className="chat-attach-media chat-attach-video-btn"
                    onClick={() =>
                      onAttachPreview({
                        url: href,
                        name: m.attachmentName || t(locale, "video"),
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
                      {t(locale, "voiceNote")}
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
                          name: m.attachmentName || t(locale, "file"),
                          kind: "file",
                          mime: m.attachmentMime,
                        })
                      }
                    >
                      <span aria-hidden>📎</span>
                      <span>{m.attachmentName || t(locale, "openFile")}</span>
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
                      ? t(locale, "read")
                      : m.status === "delivered"
                        ? t(locale, "delivered")
                        : t(locale, "sent")
                  }
                  title={
                    m.status === "read"
                      ? t(locale, "read")
                      : m.status === "delivered"
                        ? t(locale, "delivered")
                        : t(locale, "sent")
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