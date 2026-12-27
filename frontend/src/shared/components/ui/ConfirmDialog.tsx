"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "./Button";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { locale } = useAuth();
  if (!open || typeof document === "undefined") return null;

  // Portaled so contained feed slides (content-visibility) can't trap the fixed sheet
  const host = document.querySelector<HTMLElement>(".app-shell") ?? document.body;
  return createPortal(
    <div className="confirm-sheet" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <button type="button" className="confirm-backdrop" aria-label={t(locale, "close")} onClick={onCancel} />
      <div className="confirm-panel glass">
        <h2 id="confirm-title" className="confirm-title">
          {title}
        </h2>
        <p className="confirm-message">{message}</p>
        <div className="confirm-actions">
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
            {cancelLabel ?? t(locale, "cancel")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={danger ? "danger" : "primary"}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? t(locale, "working") : (confirmLabel ?? t(locale, "delete"))}
          </Button>
        </div>
      </div>
    </div>,
    host,
  );
}
