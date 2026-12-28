"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { Locale } from "@/shared/types/models";
import { t } from "@/shared/i18n/translations";
import { BrandLogo } from "./BrandLogo";
import { BrandWordmark } from "./BrandWordmark";

/* Inline so the splash stays dark and readable when the stylesheet is slow or missing (first app launch, offline shell). */
const splashBase: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 90,
  display: "grid",
  placeItems: "center",
  overflow: "hidden",
  backgroundColor: "#0b3d4a",
  color: "#f7fbfc",
};
const atmosphereBase: CSSProperties = { position: "absolute", inset: 0, overflow: "hidden" };
const photoBase: CSSProperties = {
  position: "absolute",
  left: 0,
  bottom: 0,
  width: "100%",
  height: "44%",
  objectFit: "cover",
};
const coreBase: CSSProperties = { position: "relative", zIndex: 1, textAlign: "center" };

export function BrandSplash({
  locale = "en",
  caption,
}: {
  locale?: Locale;
  caption?: string;
}) {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let wasOffline = !navigator.onLine;
    const sync = () => {
      const nowOffline = !navigator.onLine;
      if (wasOffline && !nowOffline) {
        window.location.reload();
        return;
      }
      wasOffline = nowOffline;
      setOffline(nowOffline);
    };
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
      style={splashBase}
    >
      <div className="brand-splash-atmosphere" aria-hidden style={atmosphereBase}>
        <span className="brand-splash-rings" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="brand-splash-photo brand-splash-photo--sky"
          src="/brand/auth-sky.jpg"
          alt=""
          width={1600}
          height={900}
          style={photoBase}
        />
        <span className="brand-splash-wash" />
      </div>

      <div className="brand-splash-core" style={coreBase}>
        <BrandLogo className="brand-splash-logo" title={t(locale, "brand")} size={88} />
        <BrandWordmark className="brand-splash-mark" locale={locale} showMark={false} />
        {offline ? (
          <div className="brand-splash-offline">
            <span className="brand-splash-offline-icon" aria-hidden>
              <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
                <path d="M23.64 7c-.45-.34-4.93-4-11.64-4-1.5 0-2.89.19-4.15.48L18.18 13.8 23.64 7zm-6.6 8.22L3.27 1.44 2 2.72l2.05 2.06C1.91 5.76.59 6.82.36 7l11.63 14.49.01.01.01-.01 3.9-4.86 3.32 3.32 1.27-1.27-3.46-3.46z" />
              </svg>
            </span>
            <p className="brand-splash-offline-title">{t(locale, "offlineTitle")}</p>
            <p className="brand-splash-offline-body">{t(locale, "splashOfflineBody")}</p>
            <button type="button" className="brand-splash-retry" onClick={() => window.location.reload()}>
              {t(locale, "splashRetry")}
            </button>
            <p className="brand-splash-offline-hint">{t(locale, "splashAutoRetry")}</p>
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
