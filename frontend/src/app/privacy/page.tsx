"use client";

import Link from "next/link";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";

export default function PrivacyPage() {
  const { locale } = useAuth();
  return (
    <main className="page-stack" style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem" }}>
      <h1>{t(locale, "privacy")}</h1>
      <p>{t(locale, "privacyP1")}</p>
      <p>{t(locale, "privacyP2")}</p>
      <p>{t(locale, "privacyP3")}</p>
      <p>{t(locale, "privacyP4")}</p>
      <p>{t(locale, "privacyP5")}</p>
      <p className="meta">
        <Link href="/">{t(locale, "brand")}</Link>
      </p>
    </main>
  );
}
