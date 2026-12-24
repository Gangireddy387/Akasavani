"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { DeleteAccountForm } from "@/modules/auth/components/DeleteAccountForm";
import { LanguageSwitch } from "@/shared/components/LanguageSwitch";

function DeleteAccountInner() {
  const { locale, setLocale, user, loading } = useAuth();
  const searchParams = useSearchParams();
  const done = searchParams.get("done") === "1";

  return (
    <main className="legal-page">
      <LanguageSwitch locale={locale} onChange={setLocale} />
      <h1>{t(locale, "deleteAccount")}</h1>
      {done || !user ? (
        done ? (
          <p>{t(locale, "deleteAccountDone")}</p>
        ) : loading ? (
          <p>{t(locale, "loading")}</p>
        ) : (
          <>
            <p>{t(locale, "deleteAccountSignIn")}</p>
            <p>
              <Link href="/login?next=/delete-account">{t(locale, "login")}</Link>
            </p>
          </>
        )
      ) : (
        <DeleteAccountForm />
      )}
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

export default function DeleteAccountPage() {
  return (
    <Suspense fallback={null}>
      <DeleteAccountInner />
    </Suspense>
  );
}
