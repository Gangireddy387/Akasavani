"use client";

import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { LegalPage } from "@/shared/components/LegalPage";

export default function CommunityGuidelinesPage() {
  const { locale } = useAuth();
  return (
    <LegalPage
      title={t(locale, "communityGuidelines")}
      links={[
        { href: "/privacy", label: t(locale, "privacy") },
        { href: "/terms", label: t(locale, "terms") },
        { href: "/", label: t(locale, "brand") },
      ]}
    >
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
    </LegalPage>
  );
}
