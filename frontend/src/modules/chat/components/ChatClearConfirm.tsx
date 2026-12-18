import { Button } from "@/shared/components/ui";
import type { ChatConversation } from "@/shared/services/api-client";

type Props = {
  active: ChatConversation;
  clearing: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ChatClearConfirm({ active, clearing, onCancel, onConfirm }: Props) {
  return (
    <div
      className="chat-preview-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Clear chat"
      onClick={() => !clearing && onCancel()}
    >
      <div className="chat-clear-panel" onClick={(e) => e.stopPropagation()}>
        <h3>Clear this chat?</h3>
        <p>
          Messages will be removed from your view only. {active.title} will still see the chat
          history.
        </p>
        <div className="chat-clear-actions">
          <Button type="button" size="sm" variant="ghost" disabled={clearing} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={clearing}
            onClick={onConfirm}
          >
            {clearing ? "Clearing…" : "Clear chat"}
          </Button>
        </div>
      </div>
    </div>
  );
}