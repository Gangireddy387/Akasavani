import { env } from "../../config/env.js";
import { withSignedMediaUrl } from "./mediaSign.js";

const UPLOAD_RE = /\/uploads\/[A-Za-z0-9._-]+/i;

function rewriteValue(value: unknown): unknown {
  if (typeof value === "string" && UPLOAD_RE.test(value)) {
    return withSignedMediaUrl(value) || value;
  }
  if (Array.isArray(value)) return value.map(rewriteValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = rewriteValue(v);
    }
    return out;
  }
  return value;
}

/**
 * Deep-rewrite /uploads paths in JSON API responses:
 * - HMAC query signatures when PROTECT_UPLOADS is on
 * - CDN_BASE_URL prefix when configured
 */
export function signJsonMediaPayload<T>(payload: T): T {
  if (!env.protectUploads && !env.cdnBaseUrl) return payload;
  return rewriteValue(payload) as T;
}
