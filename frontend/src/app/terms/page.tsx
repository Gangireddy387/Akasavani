"use client";

import Link from "next/link";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { LanguageSwitch } from "@/shared/components/LanguageSwitch";

export default function TermsPage() {
  const { locale, setLocale } = useAuth();
  return (
    <main className="legal-page">
      <LanguageSwitch locale={locale} onChange={setLocale} />
      <h1>{t(locale, "terms")}</h1>
      <p>{t(locale, "termsP1")}</p>
      <p>{t(locale, "termsP2")}</p>
      <p>{t(locale, "termsP3")}</p>
      <p>{t(locale, "termsP4")}</p>
      <p className="meta">
        <Link href="/privacy">{t(locale, "privacy")}</Link>
        {" · "}
        <Link href="/community-guidelines">{t(locale, "communityGuidelines")}</Link>
        {" · "}
        <Link href="/delete-account">{t(locale, "deleteAccount")}</Link>
        {" · "}
        <Link href="/">{t(locale, "brand")}</Link>
      </p>
    </main>
  );
}
