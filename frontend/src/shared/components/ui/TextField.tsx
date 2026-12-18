"use client";

import type { InputHTMLAttributes, ReactNode } from "react";

type FieldSize = "sm" | "md";

export function TextField({
  label,
  hint,
  error,
  size = "md",
  className = "",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  label?: ReactNode;
  hint?: string;
  error?: string;
  size?: FieldSize;
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      {label && <span className="field-label">{label}</span>}
      <input
        className={`control ${size === "sm" ? "control-sm" : ""} ${
          error ? "is-error" : ""
        }`}
        {...props}
      />
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}
