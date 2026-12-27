"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { DeleteAccountForm } from "@/modules/auth/components/DeleteAccountForm";
import { LegalPage } from "@/shared/components/LegalPage";

function DeleteAccountInner() {
  const { locale, user } = useAuth();
  const searchParams = useSearchParams();
  const done = searchParams.get("done") === "1";

  return (
    <LegalPage
      title={t(locale, "deleteAccount")}
      links={[
        { href: "/privacy", label: t(locale, "privacyPolicy") },
        { href: "/terms", label: t(locale, "terms") },
        { href: "/", label: t(locale, "brand") },
      ]}
    >
      {done ? (
        <p>{t(locale, "deleteAccountDone")}</p>
      ) : user ? (
        <DeleteAccountForm />
      ) : (
        <>
          <p>{t(locale, "deleteAccountWebIntro")}</p>
          <ol>
            <li>{t(locale, "deleteAccountStep1")}</li>
            <li>{t(locale, "deleteAccountStep2")}</li>
            <li>{t(locale, "deleteAccountStep3")}</li>
          </ol>
          <p>{t(locale, "deleteAccountWebNote")}</p>
          <p>
            <Link className="legal-signin" href="/login?next=/delete-account">
              {t(locale, "login")}
            </Link>
          </p>
        </>
      )}
    </LegalPage>
  );
}

export default function DeleteAccountPage() {
  return (
    <Suspense fallback={null}>
      <DeleteAccountInner />
    </Suspense>
  );
}
