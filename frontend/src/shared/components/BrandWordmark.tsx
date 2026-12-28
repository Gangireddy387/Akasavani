"use client";

import { dict } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { BrandLogo } from "./BrandLogo";

const BRANDS: Record<Locale, string> = {
  en: dict.en.brand,
  te: dict.te.brand,
  hi: dict.hi.brand,
  ta: "ஆகாசவாணி",
  kn: "ಆಕಾಶವಾಣಿ",
  mr: "आकाशवाणी",
  bn: "আকাশবাণী",
};

/** Brand mark + localized wordmark for the active language. */
export function BrandWordmark({
  className = "",
  locale = "en",
  showMark = true,
}: {
  className?: string;
  locale?: Locale;
  /** Show the sky-wave logo mark beside the name */
  showMark?: boolean;
}) {
  const label = BRANDS[locale] || BRANDS.en;

  return (
    <span className={`brand-wordmark ${showMark ? "has-mark" : ""} ${className}`} aria-label={label}>
      {showMark && <BrandLogo className="brand-wordmark-logo" title={label} />}
      <span className="brand-wordmark-text is-in">{label}</span>
    </span>
  );
}

/** Timing used by login splash / brand presentation. */
export const BRAND_CYCLE_MS = 4200;
