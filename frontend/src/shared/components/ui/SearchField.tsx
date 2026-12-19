"use client";

import type { FormEvent, InputHTMLAttributes } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";

export function SearchField({
  value,
  onChange,
  onSearch,
  placeholder,
  className = "",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  onSearch: () => void;
}) {
  const { locale } = useAuth();
  const searchPlaceholder = placeholder ?? t(locale, "searchEllipsis");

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
      <button type="submit" className="ui-search-icon" aria-label={t(locale, "search")}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden>
          <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" />
          <path
            d="M16.2 16.2 20 20"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={searchPlaceholder}
        className="ui-search-input"
        autoComplete="off"
        enterKeyHint="search"
        aria-label={props["aria-label"] || searchPlaceholder}
        {...props}
      />
      {hasValue && (
        <button
          type="button"
          className="ui-search-clear"
          aria-label={t(locale, "clearSearch")}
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
    </form>
  );
}
