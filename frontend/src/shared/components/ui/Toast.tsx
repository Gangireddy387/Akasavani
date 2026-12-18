"use client";

import type { ReactNode } from "react";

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
}: {
  children: ReactNode;
  tone?: ToastTone;
  className?: string;
}) {
  return (
    <div className={`${tones[tone]} ${className}`} role="status">
      {children}
    </div>
  );
}
