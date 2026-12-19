import * as Sentry from "@sentry/node";
import { env } from "../../config/env.js";

let enabled = false;

/** Initialise Sentry when SENTRY_DSN is set. No-op otherwise. */
export function initSentry() {
  const dsn = env.sentryDsn;
  if (!dsn || enabled) return;
  Sentry.init({
    dsn,
    environment: env.nodeEnv,
    tracesSampleRate: env.isProd ? 0.1 : 0,
  });
  enabled = true;
}

export function captureException(err: unknown) {
  if (!enabled) return;
  Sentry.captureException(err);
}

export async function flushSentry(timeoutMs = 2000) {
  if (!enabled) return;
  await Sentry.flush(timeoutMs);
}
