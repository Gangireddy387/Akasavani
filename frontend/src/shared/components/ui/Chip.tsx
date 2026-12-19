"use client";

import type { ReactNode } from "react";

export type ChipTone = "primary" | "success" | "tertiary" | "neutral" | "error";

const tones: Record<ChipTone, string> = {
  primary: "bg-[var(--primary-container)] text-[var(--on-primary-container)]",
  success: "bg-[var(--success-container)] text-[var(--on-success-container)]",
  tertiary: "bg-[var(--tertiary-container)] text-[var(--on-tertiary-container)]",
  neutral: "bg-[var(--surface-variant)] text-[var(--on-surface-variant)]",
  error: "bg-[var(--error-container)] text-[var(--on-error-container)]",
};

export function Chip({
  children,
  tone = "primary",
  className = "",
  title,
}: {
  children: ReactNode;
  tone?: ChipTone;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[length:var(--fs-xs)] font-bold leading-none sm:px-2.5 sm:py-1 ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
