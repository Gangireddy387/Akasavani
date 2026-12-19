"use client";

import Link from "next/link";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";

export default function CommunityGuidelinesPage() {
  const { locale } = useAuth();
  return (
    <main className="page-stack" style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem" }}>
      <h1>{t(locale, "communityGuidelines")}</h1>
      <p>{t(locale, "guidelinesIntro")}</p>
      <ul>
        <li>{t(locale, "guideline1")}</li>
        <li>{t(locale, "guideline2")}</li>
        <li>{t(locale, "guideline3")}</li>
        <li>{t(locale, "guideline4")}</li>
        <li>{t(locale, "guideline5")}</li>
        <li>{t(locale, "guideline6")}</li>
        <li>{t(locale, "guideline7")}</li>
      </ul>
      <p className="meta">
        <Link href="/">{t(locale, "brand")}</Link>
      </p>
    </main>
  );
}
