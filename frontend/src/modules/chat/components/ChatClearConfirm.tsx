import { Button } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { ChatConversation } from "@/shared/services/api-client";
import type { Locale } from "@/shared/types/models";

type Props = {
  locale: Locale;
  active: ChatConversation;
  clearing: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ChatClearConfirm({ locale, active, clearing, onCancel, onConfirm }: Props) {
  return (
    <div
      className="chat-preview-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, "clearChat")}
      onClick={() => !clearing && onCancel()}
    >
      <div className="chat-clear-panel" onClick={(e) => e.stopPropagation()}>
        <h3>{t(locale, "clearChatConfirm")}</h3>
        <p>
          {t(locale, "clearChatBody")} {active.title}
        </p>
        <div className="chat-clear-actions">
          <Button type="button" size="sm" variant="ghost" disabled={clearing} onClick={onCancel}>
            {t(locale, "cancel")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={clearing}
            onClick={onConfirm}
          >
            {clearing ? t(locale, "clearing") : t(locale, "clearChat")}
          </Button>
        </div>
      </div>
    </div>
  );
}