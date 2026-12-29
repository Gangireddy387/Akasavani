"use client";

import "@/styles/09-misc.css";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  buildAppDeepPath,
  districtBrandLine,
  type ShareModule,
} from "@/shared/utils/whatsappShare";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { track } from "@/shared/analytics/analytics";
import { LinkActions } from "@/shared/components/LinkActions";

const MODULES = new Set<ShareModule>([
  "post",
  "job",
  "event",
  "alert",
  "classified",
  "civic",
]);

function asModule(raw: string): ShareModule {
  return MODULES.has(raw as ShareModule) ? (raw as ShareModule) : "post";
}

export function ShareLanding({
  module: rawModule,
  id,
  district,
  mandal,
  title,
}: {
  module: string;
  id: string;
  district: string;
  mandal: string;
  title: string;
}) {
  const { locale, user, guestPlace, setGuestPlace } = useAuth();
  const shareModule = asModule(rawModule);
  const brand = districtBrandLine(district || null, shareModule, locale);
  const href = id
    ? buildAppDeepPath({ module: shareModule, id, district: district || null })
    : "/app";
  const place = [mandal, district].filter(Boolean).join(" · ");
  const [visitUrl, setVisitUrl] = useState("");

  useEffect(() => {
    setVisitUrl(window.location.href);
    track("share_visit", {
      module: shareModule,
      district: district || null,
    });
  }, [shareModule, district]);

  return (
    <main className="share-landing">
      <div className="share-landing-card">
        <p className="share-landing-brand">{brand}</p>
        <h1 className="share-landing-title">{title || t(locale, "openInAkasavani")}</h1>
        {place ? <p className="share-landing-place">📍 {place}</p> : null}
        <p className="share-landing-copy">
          {t(locale, "shareLandingCopy")}
        </p>
        {visitUrl ? <LinkActions locale={locale} value={visitUrl} kind="url" /> : null}
        <div className="share-landing-actions">
          <Link
            href={href}
            className="share-landing-cta"
            onClick={() => {
              // Visitors land in the shared item's district so it is in their list.
              if (!user && !guestPlace && district) {
                setGuestPlace({ state: "", district, mandal: mandal || "", village: "" });
              }
            }}
          >
            {t(locale, "openInApp")}
          </Link>
          <Link
            href={`/login?next=${encodeURIComponent(href)}`}
            className="share-landing-secondary"
          >
            {t(locale, "login")}
          </Link>
        </div>
      </div>
    </main>
  );
}
