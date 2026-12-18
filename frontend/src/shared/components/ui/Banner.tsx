"use client";

import type { ReactNode } from "react";

type Tone = "info" | "success" | "warning" | "danger";

const tones: Record<Tone, string> = {
  info: "bg-[var(--primary-container)] text-[var(--on-primary-container)] border-[color-mix(in_srgb,var(--primary)_22%,transparent)]",
  success:
    "bg-[var(--success-container)] text-[var(--on-success-container)] border-[color-mix(in_srgb,var(--success)_22%,transparent)]",
  warning:
    "bg-[var(--tertiary-container)] text-[var(--on-tertiary-container)] border-[color-mix(in_srgb,var(--tertiary)_25%,transparent)]",
  danger:
    "bg-[var(--error-container)] text-[var(--on-error-container)] border-[color-mix(in_srgb,var(--error)_22%,transparent)]",
};

export function Banner({
  title,
  children,
  tone = "info",
  className = "",
  size = "md",
}: {
  title?: ReactNode;
  children?: ReactNode;
  tone?: Tone;
  className?: string;
  size?: "sm" | "md";
}) {
  const compact = size === "sm";
  return (
    <div
      className={`border ${tones[tone]} ${className} ${
        compact ? "rounded-[12px] px-3 py-2" : "rounded-[16px] px-4 py-3"
      }`}
    >
      {title && <p className={`font-bold ${compact ? "text-xs" : "text-sm"}`}>{title}</p>}
      {children && (
        <div className={`${compact ? "text-xs" : "text-sm"} ${title ? "mt-0.5 opacity-90" : ""}`}>
          {children}
        </div>
      )}
    </div>
  );
}
