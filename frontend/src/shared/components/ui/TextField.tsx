"use client";

import { useId, type InputHTMLAttributes, type ReactNode } from "react";

type FieldSize = "sm" | "md";

export function TextField({
  label,
  hint,
  error,
  size = "md",
  className = "",
  id,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  label?: ReactNode;
  hint?: string;
  error?: string;
  size?: FieldSize;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <div className={`block min-w-0 ${className}`}>
      {label && (
        <label className="field-label" htmlFor={inputId}>
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`control ${size === "sm" ? "control-sm" : ""} ${
          error ? "is-error" : ""
        }`}
        {...props}
      />
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
