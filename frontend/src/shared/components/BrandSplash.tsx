"use client";

import type { Locale } from "@/shared/types/models";
import { t } from "@/shared/i18n/translations";
import { BrandWordmark } from "./BrandWordmark";

export function BrandSplash({
  locale = "en",
  caption,
}: {
  locale?: Locale;
  caption?: string;
}) {
  return (
    <div
      className="brand-splash"
      role="status"
      aria-live="polite"
      aria-label={caption || t(locale, "brand")}
    >
      <div className="brand-splash-atmosphere" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="brand-splash-photo brand-splash-photo--sky"
          src="/brand/auth-sky.jpg"
          alt=""
          width={1600}
          height={900}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="brand-splash-photo brand-splash-photo--village"
          src="/brand/auth-community.jpg"
          alt=""
          width={640}
          height={640}
        />
        <span className="brand-splash-sky" />
        <span className="brand-splash-glow" />
        <span className="brand-splash-wash" />
      </div>

      <div className="brand-splash-core">
        <BrandWordmark className="brand-splash-mark" locale={locale} />
        <div className="brand-splash-line" aria-hidden />
        {caption && <p className="brand-splash-caption">{caption}</p>}
      </div>

      <p className="brand-splash-credit">{t(locale, "developedByCredit")}</p>
    </div>
  );
}
