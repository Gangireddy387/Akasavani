"use client";

import type { ReactNode, TextareaHTMLAttributes } from "react";

type FieldSize = "sm" | "md";

export function TextArea({
  label,
  hint,
  error,
  size = "md",
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: ReactNode;
  hint?: string;
  error?: string;
  size?: FieldSize;
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      {label && <span className="field-label">{label}</span>}
      <textarea
        className={`control ${size === "sm" ? "control-sm min-h-20" : "min-h-24"} resize-y ${
          error ? "is-error" : ""
        }`}
        {...props}
      />
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}
