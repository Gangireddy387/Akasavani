"use client";

import type { Locale } from "@/shared/types/models";
import { t } from "@/shared/i18n/translations";
import { BrandLogo } from "./BrandLogo";
import { BrandWordmark } from "./BrandWordmark";

export function BrandSplash({
  locale = "en",
  caption,
}: {
  locale?: Locale;
  caption?: string;
}) {
  const pillars = [t(locale, "feed"), t(locale, "circles"), t(locale, "jobs"), t(locale, "radio")];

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
        <BrandLogo className="brand-splash-logo" title={t(locale, "brand")} size={88} />
        <BrandWordmark className="brand-splash-mark" locale={locale} showMark={false} />
        <div className="brand-splash-line" aria-hidden />
        <p className="brand-splash-tagline">{t(locale, "tagline")}</p>
        <p className="brand-splash-scope">{t(locale, "landingPointFeed")}</p>
        <ul className="brand-splash-pillars">
          {pillars.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
        <p className="brand-splash-langs">{t(locale, "splashLanguages")}</p>
        <div className="brand-splash-progress" aria-hidden>
          <span />
        </div>
        {caption && <p className="brand-splash-caption">{caption}</p>}
      </div>

      <p className="brand-splash-credit">{t(locale, "developedByCredit")}</p>
    </div>
  );
}
