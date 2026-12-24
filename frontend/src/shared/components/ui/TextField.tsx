"use client";

import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";

type FieldSize = "sm" | "md";

function EyeIcon({ off }: { off?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M2.5 12s3.4-6.5 9.5-6.5S21.5 12 21.5 12 18.1 18.5 12 18.5 2.5 12 2.5 12Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8" />
      {off ? (
        <path d="M4 20 20 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      ) : null}
    </svg>
  );
}

export function TextField({
  label,
  hint,
  error,
  size = "md",
  className = "",
  id,
  type,
  revealLabel = "Show password",
  hideLabel = "Hide password",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  label?: ReactNode;
  hint?: string;
  error?: string;
  size?: FieldSize;
  revealLabel?: string;
  hideLabel?: string;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [revealed, setRevealed] = useState(false);
  const passwordField = type === "password";
  const inputType = passwordField && revealed ? "text" : type;

  const input = (
    <input
      id={inputId}
      type={inputType}
      className={`control ${size === "sm" ? "control-sm" : ""} ${
        error ? "is-error" : ""
      } ${passwordField ? "control-password" : ""}`}
      {...props}
    />
  );

  return (
    <div className={`block min-w-0 ${className}`}>
      {label && (
        <label className="field-label" htmlFor={inputId}>
          {label}
        </label>
      )}
      {passwordField ? (
        <div className="password-field">
          {input}
          <button
            type="button"
            className="password-toggle"
            aria-label={revealed ? hideLabel : revealLabel}
            aria-pressed={revealed}
            disabled={props.disabled}
            onClick={() => setRevealed((value) => !value)}
          >
            <EyeIcon off={revealed} />
          </button>
        </div>
      ) : (
        input
      )}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
