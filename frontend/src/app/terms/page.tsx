"use client";

import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { LegalPage } from "@/shared/components/LegalPage";

export default function TermsPage() {
  const { locale } = useAuth();
  return (
    <LegalPage
      title={t(locale, "terms")}
      links={[
        { href: "/privacy", label: t(locale, "privacy") },
        { href: "/community-guidelines", label: t(locale, "communityGuidelines") },
        { href: "/delete-account", label: t(locale, "deleteAccount") },
        { href: "/", label: t(locale, "brand") },
      ]}
    >
      <p>{t(locale, "termsP1")}</p>
      <p>{t(locale, "termsP2")}</p>
      <p>{t(locale, "termsP3")}</p>
      <p>{t(locale, "termsP4")}</p>
    </LegalPage>
  );
}
