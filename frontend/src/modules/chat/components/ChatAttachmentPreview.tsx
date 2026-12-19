import { Button } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

export type AttachPreviewState = {
  url: string;
  name: string;
  kind: "image" | "video" | "file";
  mime?: string;
};

type Props = {
  locale: Locale;
  attachPreview: AttachPreviewState;
  onClose: () => void;
};

export function ChatAttachmentPreview({ locale, attachPreview, onClose }: Props) {
  return (
    <div
      className="chat-preview-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, "attachmentPreview")}
      onClick={onClose}
    >
      <div className="chat-preview-panel" onClick={(e) => e.stopPropagation()}>
        <header className="chat-preview-head">
          <div className="chat-preview-title">
            <strong>{attachPreview.name}</strong>
            <em>
              {attachPreview.kind === "image"
                ? t(locale, "photo")
                : attachPreview.kind === "video"
                  ? t(locale, "video")
                  : attachPreview.mime || t(locale, "file")}
            </em>
          </div>
          <button
            type="button"
            className="chat-preview-close"
            aria-label={t(locale, "closePreview")}
            onClick={onClose}
          >
            ×
          </button>
        </header>

        <div className="chat-preview-body">
          {attachPreview.kind === "image" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={attachPreview.url} alt={attachPreview.name} />
          )}
          {attachPreview.kind === "video" && (
            <video src={attachPreview.url} controls playsInline autoPlay />
          )}
          {attachPreview.kind === "file" &&
            (attachPreview.mime?.includes("pdf") ||
            attachPreview.name.toLowerCase().endsWith(".pdf") ? (
              <iframe
                title={attachPreview.name}
                src={attachPreview.url}
                className="chat-preview-frame"
              />
            ) : attachPreview.mime?.startsWith("audio/") ? (
              <audio src={attachPreview.url} controls className="chat-preview-audio" />
            ) : (
              <div className="chat-preview-file-card">
                <span aria-hidden>📎</span>
                <p>{attachPreview.name}</p>
                <em>{t(locale, "previewUnavailable")}</em>
              </div>
            ))}
        </div>

        <footer className="chat-preview-actions">
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            {t(locale, "close")}
          </Button>
          <a
            href={attachPreview.url}
            download={attachPreview.name}
            className="chat-preview-download"
            target="_blank"
            rel="noreferrer"
          >
            {t(locale, "download")}
          </a>
        </footer>
      </div>
    </div>
  );
}
