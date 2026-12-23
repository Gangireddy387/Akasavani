"use client";

import { useEffect } from "react";
import { captureClientError } from "@/shared/observability/SentryRegister";
import { useAuth } from "@/shared/providers/AuthProvider";
import { Button } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";

const RELOAD_KEY = "akasavani_chunk_reload_at";

/** A page file failed to download, usually after a deploy or dev server restart. */
function isChunkError(error: Error) {
  return (
    error.name === "ChunkLoadError" || /Loading (CSS )?chunk .+ failed/i.test(error.message)
  );
}

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { locale } = useAuth();
  const chunkError = isChunkError(error);

  useEffect(() => {
    captureClientError(error);
    if (!chunkError) return;
    // Only a reload fetches the new files; the time check prevents a reload loop
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
      if (Date.now() - last < 30_000) return;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch {
      return;
    }
    window.location.reload();
  }, [error, chunkError]);

  return (
    <main className="app-error">
      <h1>{t(locale, "somethingWentWrong")}</h1>
      <p>{t(locale, "unexpectedError")}</p>
      {process.env.NODE_ENV === "development" ? (
        <pre>{`${error.name}: ${error.message}`}</pre>
      ) : null}
      <Button onClick={() => (chunkError ? window.location.reload() : reset())}>
        {t(locale, "tryAgain")}
      </Button>
    </main>
  );
}
