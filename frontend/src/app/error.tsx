"use client";

import { useEffect } from "react";
import { captureClientError } from "@/shared/observability/SentryRegister";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { locale } = useAuth();
  useEffect(() => {
    captureClientError(error);
  }, [error]);

  return (
    <main className="auth-page">
      <h1>{t(locale, "somethingWentWrong")}</h1>
      <p>{t(locale, "unexpectedError")}</p>
      <button type="button" onClick={() => reset()}>
        {t(locale, "tryAgain")}
      </button>
    </main>
  );
}
