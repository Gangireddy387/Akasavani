"use client";

import Link from "next/link";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { LanguageSwitch } from "@/shared/components/LanguageSwitch";

export default function PrivacyPage() {
  const { locale, setLocale } = useAuth();
  return (
    <main className="legal-page">
      <LanguageSwitch locale={locale} onChange={setLocale} />
      <h1>{t(locale, "privacy")}</h1>
      <p>{t(locale, "privacyP1")}</p>
      <p>{t(locale, "privacyP2")}</p>
      <p>{t(locale, "privacyP3")}</p>
      <p>{t(locale, "privacyP4")}</p>
      <p>{t(locale, "privacyP5")}</p>
      <p>{t(locale, "privacyP6")}</p>
      <p>{t(locale, "privacyP7")}</p>
      <p>{t(locale, "privacyP8")}</p>
      <p className="meta">
        <Link href="/delete-account">{t(locale, "deleteAccount")}</Link>
        {" · "}
        <Link href="/terms">{t(locale, "terms")}</Link>
        {" · "}
        <Link href="/">{t(locale, "brand")}</Link>
      </p>
    </main>
  );
}
