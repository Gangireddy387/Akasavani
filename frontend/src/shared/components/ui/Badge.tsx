"use client";

import type { ReactNode } from "react";

type Tone = "primary" | "success" | "tertiary" | "error" | "neutral";

const tones: Record<Tone, string> = {
  primary: "bg-[var(--primary)] text-[var(--on-primary)]",
  success: "bg-[var(--success)] text-[var(--on-success)]",
  tertiary: "bg-[var(--tertiary)] text-[var(--on-tertiary)]",
  error: "bg-[var(--error)] text-[var(--on-error)]",
  neutral: "bg-[var(--on-surface-variant)] text-[var(--surface)]",
};

/** Compact count / status mark — denser than Chip */
export function Badge({
  children,
  tone = "primary",
  className = "",
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex min-w-[1.25rem] items-center justify-center px-1.5 py-0.5 text-[length:var(--fs-xs)] font-bold leading-none tabular-nums ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
