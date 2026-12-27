"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "tonal" | "outline" | "ghost" | "danger" | "link";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary:
    "!bg-[var(--primary)] !text-[var(--on-primary)] hover:!bg-[var(--on-primary-container)]",
  secondary:
    "!bg-[var(--secondary)] !text-[var(--on-secondary)] hover:brightness-110",
  tonal:
    "!bg-[var(--secondary-container)] !text-[var(--on-secondary-container)] hover:!bg-[color-mix(in_srgb,var(--primary)_12%,var(--secondary-container))]",
  outline:
    "!bg-transparent !text-[var(--primary)] !border !border-[var(--outline-strong)] hover:!bg-[var(--state-hover)]",
  ghost:
    "!bg-[var(--surface-variant)] !text-[var(--on-surface-variant)] hover:!text-[var(--on-surface)] hover:!bg-[var(--state-hover)]",
  danger:
    "!bg-[var(--error-container)] !text-[var(--on-error-container)] hover:brightness-95",
  link:
    "!bg-transparent !text-[var(--primary)] !underline-offset-2 hover:!underline !px-1 !py-0.5 !font-bold",
};

const sizes: Record<Size, string> = {
  sm: "min-h-9 px-2.5 py-1.5 text-[length:var(--fs-xs)] sm:px-3",
  md: "min-h-10 px-3.5 py-2 text-[length:var(--fs-sm)] sm:px-4 sm:py-2.5",
  lg: "px-4 py-2.5 text-[length:var(--fs-md)] sm:px-5 sm:py-3",
};

export function Button({
  children,
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: Variant;
  size?: Size;
}) {
  const sizeClass = variant === "link" ? "" : sizes[size];
  return (
    <button
      type={type}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-full font-bold transition disabled:cursor-not-allowed disabled:opacity-[var(--state-disabled)] ${variants[variant]} ${sizeClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
