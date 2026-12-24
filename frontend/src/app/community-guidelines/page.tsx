"use client";

import Link from "next/link";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { LanguageSwitch } from "@/shared/components/LanguageSwitch";

export default function CommunityGuidelinesPage() {
  const { locale, setLocale } = useAuth();
  return (
    <main className="legal-page">
      <LanguageSwitch locale={locale} onChange={setLocale} />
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
        <Link href="/privacy">{t(locale, "privacy")}</Link>
        {" · "}
        <Link href="/terms">{t(locale, "terms")}</Link>
        {" · "}
        <Link href="/">{t(locale, "brand")}</Link>
      </p>
    </main>
  );
}
