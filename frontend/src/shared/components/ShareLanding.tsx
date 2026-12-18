"use client";

import "@/styles/09-misc.css";

import Link from "next/link";
import {
  buildAppDeepPath,
  districtBrandLine,
  type ShareModule,
} from "@/shared/utils/whatsappShare";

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
  const shareModule = asModule(rawModule);
  const brand = districtBrandLine(district || null, shareModule);
  const href = id
    ? buildAppDeepPath({ module: shareModule, id, district: district || null })
    : "/app";
  const place = [mandal, district].filter(Boolean).join(" · ");

  return (
    <main className="share-landing">
      <div className="share-landing-card">
        <p className="share-landing-brand">{brand}</p>
        <h1 className="share-landing-title">{title || "Open in Akasavani"}</h1>
        {place ? <p className="share-landing-place">📍 {place}</p> : null}
        <p className="share-landing-copy">
          Shared from your district feed. Open Akasavani to read, like, and follow
          local updates.
        </p>
        <div className="share-landing-actions">
          <Link href={href} className="share-landing-cta">
            Open in app
          </Link>
          <Link href="/login" className="share-landing-secondary">
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
