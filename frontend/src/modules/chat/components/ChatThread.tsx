import { FormEvent, RefObject, type Dispatch, type SetStateAction, type UIEvent } from "react";
import type { ChatConversation, ChatMessage, ChatPerson } from "@/shared/services/api-client";
import {
  IconChevronLeft,
  IconMoreVert,
  IconVideoCall,
} from "@/shared/components/NavIcons";
import { chatTitle, placeLine, peerRole } from "../utils/chatDisplay";
import { ChatMessageList } from "./ChatMessageList";
import { ChatComposeBar } from "./ChatComposeBar";
import type { AttachPreviewState } from "./ChatAttachmentPreview";
import { Button } from "@/shared/components/ui";
import { BottomNavIcon } from "@/shared/components/BottomNavIcon";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

type Props = {
  active: ChatConversation | null;
  messages: ChatMessage[];
  hasMoreMessages?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
  onThreadScroll?: (e: UIEvent<HTMLDivElement>) => void;
  user: { id: string } | null | undefined;
  peerForCall: ChatPerson | null;
  callPeer: { userId: string; name: string; isCaller: boolean } | null;
  threadRef: RefObject<HTMLDivElement | null>;
  chatMenuOpen: boolean;
  setChatMenuOpen: Dispatch<SetStateAction<boolean>>;
  setClearConfirmOpen: (v: boolean) => void;
  onOpenGroupInfo?: () => void;
  onBack: () => void;
  onBeginCall: (peer: { userId: string; name: string }, isCaller: boolean) => void;
  msgMenuId: string | null;
  setMsgMenuId: Dispatch<SetStateAction<string | null>>;
  deletingMsgId: string | null;
  openingViewOnceId: string | null;
  onDeleteMessage: (messageId: string, scope: "me" | "everyone") => void;
  onReportMessage: (messageId: string) => void;
  onOpenViewOnce: (m: ChatMessage) => void;
  onAttachPreview: (preview: AttachPreviewState) => void;
  draft: string;
  setDraft: (v: string) => void;
  draftRef: RefObject<HTMLInputElement | null>;
  fileRef: RefObject<HTMLInputElement | null>;
  token: string | null;
  pendingFile: File | null;
  pendingPreview: string | null;
  viewOnce: boolean;
  setViewOnce: Dispatch<SetStateAction<boolean>>;
  emojiOpen: boolean;
  setEmojiOpen: Dispatch<SetStateAction<boolean>>;
  recording: boolean;
  sending: boolean;
  uploading: boolean;
  onPickFile: (file: File | null) => void;
  onClearPendingFile: () => void;
  onInsertEmoji: (emoji: string) => void;
  onToggleVoiceNote: () => void;
  onSendMessage: (e: FormEvent) => void;
  locale: Locale;
};

export function ChatThread({
  active,
  messages,
  hasMoreMessages,
  loadingOlder,
  onLoadOlder,
  onThreadScroll,
  user,
  peerForCall,
  callPeer,
  threadRef,
  chatMenuOpen,
  setChatMenuOpen,
  setClearConfirmOpen,
  onOpenGroupInfo,
  onBack,
  onBeginCall,
  msgMenuId,
  setMsgMenuId,
  deletingMsgId,
  openingViewOnceId,
  onDeleteMessage,
  onReportMessage,
  onOpenViewOnce,
  onAttachPreview,
  locale,
  ...composeProps
}: Props) {
  return (
    <section className="chat-thread" aria-label={t(locale, "conversation")}>
      {!active ? (
        <div className="chat-thread-empty">
          <div className="chat-thread-empty-card">
            <span className="chat-avatar chat-avatar-lg chat-empty-icon" aria-hidden>
              <BottomNavIcon name="messages" active />
            </span>
            <h2>{t(locale, "pickSomeone")}</h2>
            <ol className="chat-how-steps">
              <li>{t(locale, "chatHowStep1")}</li>
              <li>{t(locale, "chatHowStep2")}</li>
              <li>{t(locale, "chatHowStep3")}</li>
            </ol>
          </div>
        </div>
      ) : (
        <>
          <header className="chat-thread-head">
            <button
              type="button"
              className="chat-back"
              onClick={onBack}
              aria-label={t(locale, "backToChats")}
              title={t(locale, "back")}
            >
              <IconChevronLeft size={22} />
            </button>
            <span className="chat-avatar" aria-hidden>
              {chatTitle(active, user?.id).charAt(0).toUpperCase()}
            </span>
            <div className="chat-thread-head-text">
              <h2>
                <span className="chat-name">{chatTitle(active, user?.id)}</span>
                <span
                  className={`chat-role-tag ${
                    active.type === "group"
                      ? "role-group"
                      : `role-${peerForCall?.role || "citizen"}`
                  }`}
                >
                  {active.type === "group" ? t(locale, "group") : peerRole(peerForCall, locale)}
                </span>
              </h2>
              <p className="meta !mt-0">
                {active.type === "group"
                  ? `${active.members.length} ${t(locale, "members")}`
                  : peerForCall
                    ? [peerForCall.bio?.trim() || null, placeLine(peerForCall) || null]
                        .filter(Boolean)
                        .join(" · ") || t(locale, "directChat")
                    : t(locale, "directChat")}
              </p>
            </div>
            <div className="chat-thread-actions">
              {peerForCall && (
                <button
                  type="button"
                  className="chat-icon-btn"
                  disabled={!!callPeer}
                  aria-label={t(locale, "videoCall")}
                  title={t(locale, "videoCall")}
                  onClick={() => onBeginCall({ userId: peerForCall.id, name: peerForCall.name }, true)}
                >
                  <IconVideoCall size={20} />
                </button>
              )}
              <div className="chat-menu-wrap">
                <button
                  type="button"
                  className="chat-icon-btn"
                  aria-label={t(locale, "chatMenu")}
                  aria-expanded={chatMenuOpen}
                  title={t(locale, "more")}
                  onClick={() => setChatMenuOpen((o) => !o)}
                >
                  <IconMoreVert size={20} />
                </button>
                {chatMenuOpen && (
                  <>
                    <button
                      type="button"
                      className="chat-menu-backdrop"
                      aria-label={t(locale, "closeMenu")}
                      onClick={() => setChatMenuOpen(false)}
                    />
                    <div className="chat-menu-popover" role="menu">
                      {active.type === "group" && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setChatMenuOpen(false);
                            onOpenGroupInfo?.();
                          }}
                        >
                          {t(locale, "groupInfo")}
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setChatMenuOpen(false);
                          setClearConfirmOpen(true);
                        }}
                      >
                        {t(locale, "clearChat")}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </header>

          <div className="chat-thread-body" ref={threadRef} onScroll={onThreadScroll}>
            {hasMoreMessages && (
              <div className="chat-load-older">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={loadingOlder}
                  onClick={() => onLoadOlder?.()}
                >
                  {loadingOlder ? t(locale, "loading") : t(locale, "loadOlderMessages")}
                </Button>
              </div>
            )}
            <ChatMessageList
              locale={locale}
              messages={messages}
              active={active}
              userId={user?.id}
              msgMenuId={msgMenuId}
              setMsgMenuId={setMsgMenuId}
              deletingMsgId={deletingMsgId}
              openingViewOnceId={openingViewOnceId}
              onDeleteMessage={onDeleteMessage}
              onReportMessage={onReportMessage}
              onOpenViewOnce={onOpenViewOnce}
              onAttachPreview={onAttachPreview}
            />
          </div>

          <ChatComposeBar locale={locale} {...composeProps} />
        </>
      )}
    </section>
  );
}