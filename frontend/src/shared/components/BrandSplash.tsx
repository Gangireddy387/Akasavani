"use client";

import { useEffect, useState } from "react";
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
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    const timer = window.setInterval(sync, 1000);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      window.clearInterval(timer);
    };
  }, []);

  return (
    <div
      className="brand-splash"
      role="status"
      aria-live="polite"
      aria-label={offline ? t(locale, "offlineTitle") : caption || t(locale, "brand")}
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
        {offline ? (
          <div className="brand-splash-offline">
            <p className="brand-splash-offline-title">{t(locale, "offlineTitle")}</p>
            <p className="brand-splash-offline-body">{t(locale, "splashOfflineBody")}</p>
            <button type="button" className="brand-splash-retry" onClick={() => window.location.reload()}>
              {t(locale, "splashRetry")}
            </button>
          </div>
        ) : (
          <>
            <div className="brand-splash-progress" aria-hidden>
              <span />
            </div>
            {caption && <p className="brand-splash-caption">{caption}</p>}
          </>
        )}
      </div>
    </div>
  );
}
