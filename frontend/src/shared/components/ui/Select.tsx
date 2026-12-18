"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

export type SelectOption = {
  value: string;
  label: string;
};

type ChangeEventLike = { target: { value: string } };

export function Select({
  label,
  options,
  value,
  onChange,
  hint,
  error,
  placeholder = "Select option",
  className = "",
  disabled = false,
  size = "md",
}: {
  label?: ReactNode;
  options: SelectOption[];
  value?: string;
  onChange?: (event: ChangeEventLike) => void;
  hint?: string;
  error?: string;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  size?: "sm" | "md";
}) {
  const compact = size === "sm";
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selected = options.find((opt) => opt.value === value);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onEsc(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(
      0,
      options.findIndex((opt) => opt.value === value),
    );
    setActiveIndex(idx);
  }, [open, options, value]);

  function choose(next: string) {
    onChange?.({ target: { value: next } });
    setOpen(false);
  }

  function onTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(true);
    }
  }

  function onListKeyDown(e: KeyboardEvent<HTMLUListElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + options.length) % options.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const opt = options[activeIndex];
      if (opt) choose(opt.value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className={`relative block min-w-0 ${className}`} ref={rootRef}>
      {label && <span className="field-label">{label}</span>}

      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={onTriggerKeyDown}
        className={`control flex items-center justify-between gap-2 text-left ${
          compact ? "control-sm" : ""
        } ${open ? "is-open" : ""} ${error ? "is-error" : ""} ${
          disabled ? "cursor-not-allowed opacity-[var(--state-disabled)]" : "cursor-pointer"
        }`}
      >
        <span
          className={`truncate font-medium ${
            selected ? "text-[var(--on-surface)]" : "text-[var(--text-soft)]"
          }`}
        >
          {selected?.label || placeholder}
        </span>
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center bg-[var(--primary-container)] text-[var(--primary)] transition ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path
              d="M2.5 4.5L6 8L9.5 4.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          tabIndex={-1}
          onKeyDown={onListKeyDown}
          className="absolute z-50 mt-2 max-h-64 w-full overflow-auto border border-[var(--outline)] bg-[var(--surface)] p-1.5 shadow-[var(--elevation-3)]"
        >
          {options.map((opt, index) => {
            const isSelected = opt.value === value;
            const isActive = index === activeIndex;
            return (
              <li key={opt.value} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(opt.value)}
                  className={`list-row flex w-full items-center justify-between gap-3 border-0 px-3 py-2.5 text-left text-sm font-medium transition ${
                    isSelected
                      ? "is-selected"
                      : isActive
                        ? "bg-[var(--state-hover)] text-[var(--on-surface)]"
                        : "text-[var(--on-surface-variant)]"
                  }`}
                >
                  <span>{opt.label}</span>
                  {isSelected && (
                    <span className="text-[var(--primary)]" aria-hidden>
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                        <path
                          d="M2.5 7.2L5.5 10.2L11.5 3.8"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
