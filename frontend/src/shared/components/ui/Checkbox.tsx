"use client";

import type { InputHTMLAttributes, ReactNode } from "react";

export function Checkbox({
  label,
  description,
  className = "",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: ReactNode;
  description?: string;
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 ${className}`}>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 shrink-0 accent-[var(--sky)]"
        {...props}
      />
      <span>
        <span className="block text-sm font-semibold text-[var(--text)]">{label}</span>
        {description && (
          <span className="mt-0.5 block text-xs text-[var(--text-soft)]">{description}</span>
        )}
      </span>
    </label>
  );
}
