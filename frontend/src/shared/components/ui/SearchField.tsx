"use client";

import type { FormEvent, InputHTMLAttributes } from "react";
import { Button } from "./Button";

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

  return (
    <form
      onSubmit={submit}
      className={`flex min-h-[2.75rem] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface-variant)] p-1 pl-2.5 transition focus-within:border-[color-mix(in_srgb,var(--primary)_40%,transparent)] focus-within:bg-[var(--surface)] focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_12%,transparent)] ${className}`}
    >
      <span
        className="shrink-0 text-[length:var(--fs-lg)] leading-none text-[var(--primary)]"
        aria-hidden
      >
        ⌕
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 border-0 bg-transparent px-1.5 py-2 text-[length:var(--fs-md)] text-[var(--on-surface)] outline-none placeholder:text-[var(--text-soft)]"
        {...props}
      />
      <Button type="submit" variant="primary" size="sm" className="shrink-0">
        {buttonLabel}
      </Button>
    </form>
  );
}
