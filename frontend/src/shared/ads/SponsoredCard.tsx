"use client";

import { ExternalLink, MessageCircle, Phone } from "lucide-react";
import { useEffect, useRef } from "react";
import { t } from "@/shared/i18n/translations";
import type { LocalAd, Locale } from "@/shared/types/models";
import { SafeImage } from "@/shared/components/ui/SafeImage";
import { resolveMediaUrl } from "@/shared/utils/mediaUrl";
import { adCtaHref, recordAdClick, recordAdImpression } from "./sponsored";

const CTA = {
  call: { key: "adCallNow", Icon: Phone },
  whatsapp: { key: "adWhatsApp", Icon: MessageCircle },
  link: { key: "adVisit", Icon: ExternalLink },
} as const;

/** A paid local business ad, always labelled as sponsored. */
export function SponsoredCard({
  ad,
  locale,
  variant = "inline",
  preview = false,
}: {
  ad: LocalAd;
  locale: Locale;
  variant?: "story" | "inline";
  /** Advertiser's own draft: nothing is counted. */
  preview?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || preview) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        recordAdImpression(ad.id);
        observer.disconnect();
      },
      { threshold: 0.5 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ad.id, preview]);

  const href = adCtaHref(ad);
  const cta = ad.ctaKind !== "none" ? CTA[ad.ctaKind] : null;
  const image = ad.imageUrl?.startsWith("data:") ? ad.imageUrl : ad.imageUrl ? resolveMediaUrl(ad.imageUrl) : "";

  return (
    <article ref={ref} className={`sponsored-card is-${variant}`} aria-label={t(locale, "sponsored")}>
      {image ? (
        <div className="sponsored-media">
          <SafeImage src={image} alt="" className="sponsored-img" />
        </div>
      ) : null}
      <div className="sponsored-body">
        <span className="sponsored-label">{t(locale, "sponsored")}</span>
        <p className="sponsored-business">{ad.businessName}</p>
        <h3 className="sponsored-headline">{ad.headline}</h3>
        {ad.body ? <p className="sponsored-text">{ad.body}</p> : null}
        {href && cta ? (
          <a
            className="sponsored-cta"
            href={href}
            target={ad.ctaKind === "call" ? undefined : "_blank"}
            rel="noopener noreferrer sponsored"
            onClick={() => recordAdClick(ad.id)}
          >
            <cta.Icon size={16} aria-hidden />
            {t(locale, cta.key)}
          </a>
        ) : null}
      </div>
    </article>
  );
}
