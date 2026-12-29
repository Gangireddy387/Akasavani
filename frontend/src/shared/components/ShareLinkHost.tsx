"use client";

import "@/styles/05-feed.css";
import "@/styles/09-misc.css";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/shared/components/ui";
import { LinkActions } from "@/shared/components/LinkActions";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { SHARE_LINK_EVENT, shareOnWhatsApp, type ShareLinkDetail } from "@/shared/utils/whatsappShare";

export function ShareLinkHost() {
  const { locale } = useAuth();
  const [detail, setDetail] = useState<ShareLinkDetail | null>(null);

  useEffect(() => {
    function onShare(event: Event) {
      const custom = event as CustomEvent<ShareLinkDetail>;
      if (!custom.detail?.url) return;
      event.preventDefault();
      setDetail(custom.detail);
    }
    window.addEventListener(SHARE_LINK_EVENT, onShare);
    return () => window.removeEventListener(SHARE_LINK_EVENT, onShare);
  }, []);

  if (!detail || typeof document === "undefined") return null;
  const host = document.querySelector<HTMLElement>(".app-shell") ?? document.body;

  return createPortal(
    <div className="confirm-sheet share-link-sheet" role="dialog" aria-modal="true" aria-labelledby="share-link-title">
      <button
        type="button"
        className="confirm-backdrop"
        aria-label={t(locale, "close")}
        onClick={() => setDetail(null)}
      />
      <div className="confirm-panel glass share-link-panel">
        <h2 id="share-link-title" className="confirm-title">
          {t(locale, "shareLinkTitle")}
        </h2>
        <p className="confirm-message">{t(locale, "shareLinkHint")}</p>
        <p className="share-link-item">{detail.title}</p>
        <LinkActions locale={locale} value={detail.url} kind="url" />
        <div className="share-link-actions">
          <Button type="button" onClick={() => void shareOnWhatsApp(detail)}>
            {t(locale, "shareOnWhatsApp")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setDetail(null)}>
            {t(locale, "close")}
          </Button>
        </div>
      </div>
    </div>,
    host,
  );
}
