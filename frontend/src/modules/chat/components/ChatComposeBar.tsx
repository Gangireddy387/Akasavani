import { FormEvent, RefObject, type Dispatch, type SetStateAction } from "react";
import { IconAttach, IconEmoji, IconSend } from "@/shared/components/NavIcons";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { CHAT_EMOJIS } from "../constants";

type Props = {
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

export function ChatComposeBar({
  draft,
  setDraft,
  draftRef,
  fileRef,
  token,
  pendingFile,
  pendingPreview,
  viewOnce,
  setViewOnce,
  emojiOpen,
  setEmojiOpen,
  recording,
  sending,
  uploading,
  onPickFile,
  onClearPendingFile,
  onInsertEmoji,
  onToggleVoiceNote,
  onSendMessage,
  locale,
}: Props) {
  return (
    <>
      {pendingFile && (
        <div className="chat-pending">
          {pendingPreview && pendingFile.type.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={pendingPreview} alt="" className="chat-pending-thumb" />
          ) : pendingPreview && pendingFile.type.startsWith("video/") ? (
            <video src={pendingPreview} className="chat-pending-thumb" muted />
          ) : (
            <span className="chat-pending-file">📎 {pendingFile.name}</span>
          )}
          {(pendingFile.type.startsWith("image/") ||
            pendingFile.type.startsWith("video/")) && (
            <button
              type="button"
              className={`chat-view-once-toggle ${viewOnce ? "is-on" : ""}`}
              aria-pressed={viewOnce}
              title={t(locale, "viewOnce")}
              onClick={() => setViewOnce((v) => !v)}
            >
              ① {t(locale, "viewOnce")}
            </button>
          )}
          <button type="button" onClick={onClearPendingFile} aria-label={t(locale, "removeFile")}>
            ×
          </button>
        </div>
      )}

      {emojiOpen && (
        <div className="chat-emoji-panel" role="listbox" aria-label={t(locale, "emojis")}>
          {CHAT_EMOJIS.map((emoji, i) => (
            <button
              key={`${emoji}-${i}`}
              type="button"
              className="chat-emoji-btn"
              onClick={() => onInsertEmoji(emoji)}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      <form className="chat-send" onSubmit={(e) => void onSendMessage(e)}>
        <input
          ref={fileRef}
          type="file"
          className="chat-visually-hidden"
          accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.zip,audio/*"
          onChange={(e) => onPickFile(e.target.files?.[0] || null)}
        />
        <div className="chat-compose-field">
          <button
            type="button"
            className={`chat-tool-btn ${emojiOpen ? "is-active" : ""}`}
            aria-label={t(locale, "emoji")}
            aria-pressed={emojiOpen}
            onClick={() => setEmojiOpen((v) => !v)}
          >
            <IconEmoji size={20} />
          </button>
          <input
            ref={draftRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={pendingFile ? t(locale, "addCaption") : t(locale, "typeMessage")}
            maxLength={2000}
            disabled={!token}
            onFocus={() => setEmojiOpen(false)}
          />
          <button
            type="button"
            className={`chat-tool-btn ${recording ? "is-recording" : ""}`}
            aria-label={recording ? t(locale, "stopVoice") : t(locale, "recordVoice")}
            aria-pressed={recording}
            disabled={uploading}
            onClick={() => void onToggleVoiceNote()}
          >
            {recording ? "■" : "🎙"}
          </button>
          <button
            type="button"
            className="chat-tool-btn"
            aria-label={t(locale, "attachFile")}
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            <IconAttach size={20} />
          </button>
        </div>
        <button
          type="submit"
          className="chat-send-btn"
          disabled={sending || uploading || (!draft.trim() && !pendingFile)}
          aria-label={uploading ? t(locale, "uploading") : t(locale, "send")}
          title={uploading ? t(locale, "uploading") : t(locale, "send")}
        >
          <IconSend size={18} />
        </button>
      </form>
    </>
  );
}