"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";

export type ToastTone = "info" | "success" | "warning" | "danger";

const tones: Record<ToastTone, string> = {
  info: "ui-toast is-info",
  success: "ui-toast is-success",
  warning: "ui-toast is-warning",
  danger: "ui-toast is-danger",
};

export function Toast({
  children,
  tone = "info",
  className = "",
  onClose,
}: {
  children: ReactNode;
  tone?: ToastTone;
  className?: string;
  onClose?: () => void;
}) {
  const { locale } = useAuth();
  return (
    <div className={`${tones[tone]} ${className}`} role="status">
      <div className="ui-toast-body">{children}</div>
      {onClose ? (
        <button
          type="button"
          className="ui-toast-close"
          onClick={onClose}
          aria-label={t(locale, "dismiss")}
        >
          ×
        </button>
      ) : null}
    </div>
  );
}
