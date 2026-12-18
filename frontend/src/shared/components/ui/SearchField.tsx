"use client";

import type { FormEvent, InputHTMLAttributes } from "react";

export function SearchField({
  value,
  onChange,
  onSearch,
  placeholder = "Search…",
  buttonLabel = "Search",
  className = "",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  buttonLabel?: string;
}) {
  function submit(e: FormEvent) {
    e.preventDefault();
    onSearch();
  }

  const hasValue = value.trim().length > 0;

  return (
    <form
      onSubmit={submit}
      className={`ui-search ${hasValue ? "has-value" : ""} ${className}`}
      role="search"
    >
      <span className="ui-search-icon" aria-hidden>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
          <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" />
          <path
            d="M16.2 16.2 20 20"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="ui-search-input"
        autoComplete="off"
        enterKeyHint="search"
        {...props}
      />
      {hasValue && (
        <button
          type="button"
          className="ui-search-clear"
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            onSearch();
          }}
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden>
            <path
              d="M7 7l10 10M17 7 7 17"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}
      <button type="submit" className="ui-search-submit">
        {buttonLabel}
      </button>
    </form>
  );
}
