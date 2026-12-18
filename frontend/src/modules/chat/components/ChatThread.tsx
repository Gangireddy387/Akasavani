import { FormEvent, RefObject, type Dispatch, type SetStateAction } from "react";
import type { ChatConversation, ChatMessage, ChatPerson } from "@/shared/services/api-client";
import {
  IconChevronLeft,
  IconMoreVert,
  IconVideoCall,
} from "@/shared/components/NavIcons";
import { placeLine, peerRole } from "../utils/chatDisplay";
import { ChatMessageList } from "./ChatMessageList";
import { ChatComposeBar } from "./ChatComposeBar";
import type { AttachPreviewState } from "./ChatAttachmentPreview";

type Props = {
  active: ChatConversation | null;
  messages: ChatMessage[];
  user: { id: string } | null | undefined;
  peerForCall: ChatPerson | null;
  callPeer: { userId: string; name: string; isCaller: boolean } | null;
  threadRef: RefObject<HTMLDivElement | null>;
  chatMenuOpen: boolean;
  setChatMenuOpen: Dispatch<SetStateAction<boolean>>;
  setClearConfirmOpen: (v: boolean) => void;
  onBack: () => void;
  onBeginCall: (peer: { userId: string; name: string }, isCaller: boolean) => void;
  msgMenuId: string | null;
  setMsgMenuId: Dispatch<SetStateAction<string | null>>;
  deletingMsgId: string | null;
  openingViewOnceId: string | null;
  onDeleteMessage: (messageId: string, scope: "me" | "everyone") => void;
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
};

export function ChatThread({
  active,
  messages,
  user,
  peerForCall,
  callPeer,
  threadRef,
  chatMenuOpen,
  setChatMenuOpen,
  setClearConfirmOpen,
  onBack,
  onBeginCall,
  msgMenuId,
  setMsgMenuId,
  deletingMsgId,
  openingViewOnceId,
  onDeleteMessage,
  onOpenViewOnce,
  onAttachPreview,
  ...composeProps
}: Props) {
  return (
    <section className="chat-thread" aria-label="Conversation">
      {!active ? (
        <div className="chat-thread-empty">
          <div className="chat-thread-empty-card">
            <span className="chat-avatar chat-avatar-lg" aria-hidden>
              M
            </span>
            <h2>Pick someone to chat</h2>
            <p>Choose a person on the left — chat opens here.</p>
          </div>
        </div>
      ) : (
        <>
          <header className="chat-thread-head">
            <button
              type="button"
              className="chat-back"
              onClick={onBack}
              aria-label="Back to chats"
              title="Back"
            >
              <IconChevronLeft size={22} />
            </button>
            <span className="chat-avatar" aria-hidden>
              {active.title.charAt(0).toUpperCase()}
            </span>
            <div className="chat-thread-head-text">
              <h2>
                <span className="chat-name">{active.title}</span>
                <span
                  className={`chat-role-tag ${
                    active.type === "group"
                      ? "role-group"
                      : `role-${peerForCall?.role || "citizen"}`
                  }`}
                >
                  {active.type === "group" ? "Group" : peerRole(peerForCall)}
                </span>
              </h2>
              <p className="meta !mt-0">
                {active.type === "group"
                  ? `${active.members.length} members`
                  : peerForCall
                    ? [peerForCall.bio?.trim() || null, placeLine(peerForCall) || null]
                        .filter(Boolean)
                        .join(" · ") || "Direct chat"
                    : "Direct chat"}
              </p>
            </div>
            <div className="chat-thread-actions">
              {peerForCall && (
                <button
                  type="button"
                  className="chat-icon-btn"
                  disabled={!!callPeer}
                  aria-label="Video call"
                  title="Video call"
                  onClick={() => onBeginCall({ userId: peerForCall.id, name: peerForCall.name }, true)}
                >
                  <IconVideoCall size={20} />
                </button>
              )}
              <div className="chat-menu-wrap">
                <button
                  type="button"
                  className="chat-icon-btn"
                  aria-label="Chat menu"
                  aria-expanded={chatMenuOpen}
                  title="More"
                  onClick={() => setChatMenuOpen((o) => !o)}
                >
                  <IconMoreVert size={20} />
                </button>
                {chatMenuOpen && (
                  <>
                    <button
                      type="button"
                      className="chat-menu-backdrop"
                      aria-label="Close menu"
                      onClick={() => setChatMenuOpen(false)}
                    />
                    <div className="chat-menu-popover" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setChatMenuOpen(false);
                          setClearConfirmOpen(true);
                        }}
                      >
                        Clear chat
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </header>

          <div className="chat-thread-body" ref={threadRef}>
            <ChatMessageList
              messages={messages}
              active={active}
              userId={user?.id}
              msgMenuId={msgMenuId}
              setMsgMenuId={setMsgMenuId}
              deletingMsgId={deletingMsgId}
              openingViewOnceId={openingViewOnceId}
              onDeleteMessage={onDeleteMessage}
              onOpenViewOnce={onOpenViewOnce}
              onAttachPreview={onAttachPreview}
            />
          </div>

          <ChatComposeBar {...composeProps} />
        </>
      )}
    </section>
  );
}