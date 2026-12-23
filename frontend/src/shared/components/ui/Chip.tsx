"use client";

import type { ReactNode } from "react";

export type ChipTone = "primary" | "success" | "tertiary" | "neutral" | "error";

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
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[length:var(--fs-xs)] font-semibold leading-none sm:px-2.5 sm:py-1 ui-chip ui-chip--${tone} ${className}`}
    >
      {children}
    </span>
  );
}
