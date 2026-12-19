"use client";

import { useEffect } from "react";

/** Initialise browser Sentry when NEXT_PUBLIC_SENTRY_DSN is set. */
export function SentryRegister() {
  useEffect(() => {
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
    if (!dsn) return;
    void import("@sentry/browser").then((Sentry) => {
      Sentry.init({
        dsn,
        environment: process.env.NODE_ENV,
        tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 0,
      });
    });
  }, []);
  return null;
}

export function captureClientError(err: unknown) {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
  if (!dsn) return;
  void import("@sentry/browser").then((Sentry) => {
    Sentry.captureException(err);
  });
}
