"use client";

import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { LegalPage } from "@/shared/components/LegalPage";

export default function PrivacyPage() {
  const { locale } = useAuth();
  return (
    <LegalPage
      title={t(locale, "privacyPolicy")}
      links={[
        { href: "/delete-account", label: t(locale, "deleteAccount") },
        { href: "/terms", label: t(locale, "terms") },
        { href: "/community-guidelines", label: t(locale, "communityGuidelines") },
        { href: "/", label: t(locale, "brand") },
      ]}
    >
      <p>{t(locale, "privacyP1")}</p>
      <p>{t(locale, "privacyP2")}</p>
      <p>{t(locale, "privacyP3")}</p>
      <p>{t(locale, "privacyP4")}</p>
      <p>{t(locale, "privacyP5")}</p>
      <p>{t(locale, "privacyP6")}</p>
      <p>{t(locale, "privacyP7")}</p>
      <p>{t(locale, "privacyP8")}</p>
      <p>{t(locale, "privacyP9")}</p>
      <p>{t(locale, "privacyP10")}</p>
      <p>{t(locale, "privacyP11")}</p>
      <p>{t(locale, "privacyP12")}</p>
      <p>{t(locale, "privacyP13")}</p>
      <p>{t(locale, "privacyAnalytics")}</p>
    </LegalPage>
  );
}
