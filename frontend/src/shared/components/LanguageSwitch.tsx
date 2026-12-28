"use client";

import type { Locale } from "@/shared/types/models";
import { t } from "@/shared/i18n/translations";
import { LOCALE_OPTIONS } from "@/shared/i18n/locales";

export function LanguageSwitch({
  locale,
  onChange,
  tone = "default",
}: {
  locale: Locale;
  onChange: (locale: Locale) => void;
  tone?: "default" | "inverse";
}) {
  return (
    <div
      className={`lang-switch ${tone === "inverse" ? "is-inverse" : ""}`}
      role="radiogroup"
      aria-label={t(locale, "language")}
    >
      {LOCALE_OPTIONS.map((opt) => (
        <button
          key={opt.code}
          type="button"
          role="radio"
          aria-checked={locale === opt.code}
          aria-label={opt.label}
          title={opt.label}
          className={`lang-switch-btn ${locale === opt.code ? "is-on" : ""}`}
          onClick={() => onChange(opt.code)}
        >
          {opt.short}
        </button>
      ))}
    </div>
  );
}
