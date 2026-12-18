import { env } from "../../config/env.js";
import { withSignedMediaUrl } from "./mediaSign.js";

const UPLOAD_RE = /\/uploads\/[A-Za-z0-9._-]+/i;

function signValue(value: unknown): unknown {
  if (typeof value === "string" && UPLOAD_RE.test(value)) {
    return withSignedMediaUrl(value) || value;
  }
  if (Array.isArray(value)) return value.map(signValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = signValue(v);
    }
    return out;
  }
  return value;
}

/** Deep-sign /uploads paths in JSON API responses when media protection is on */
export function signJsonMediaPayload<T>(payload: T): T {
  if (!env.protectUploads) return payload;
  return signValue(payload) as T;
}
