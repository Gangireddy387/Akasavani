import crypto from "crypto";
import { env } from "../../config/env.js";

function normalizeName(filePath: string) {
  return (
    String(filePath || "")
      .replace(/^https?:\/\/[^/]+/i, "")
      .replace(/^\/uploads\//i, "")
      .replace(/^uploads\//i, "")
      .split("?")[0]
      .replace(/\\/g, "/")
      .split("/")
      .pop() || ""
  );
}

export function signMediaAccess(filePath: string, ttlSec = env.mediaUrlTtlSec) {
  const file = normalizeName(filePath);
  if (!file) return "";
  const exp = Math.floor(Date.now() / 1000) + Math.max(60, ttlSec);
  const sig = crypto
    .createHmac("sha256", env.jwtSecret)
    .update(`${file}:${exp}`)
    .digest("hex");
  return `/uploads/${file}?exp=${exp}&sig=${sig}`;
}

export function verifyMediaAccess(
  filePath: string,
  expRaw: string | undefined,
  sigRaw: string | undefined,
) {
  const file = normalizeName(filePath);
  const exp = Number(expRaw || 0);
  const sig = String(sigRaw || "");
  if (!file || !exp || !sig) return false;
  if (exp < Math.floor(Date.now() / 1000)) return false;
  const expected = crypto
    .createHmac("sha256", env.jwtSecret)
    .update(`${file}:${exp}`)
    .digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
  } catch {
    return false;
  }
}

/** Relative /uploads path (optionally signed). */
export function mediaUploadPath(filePath: string, sign = env.protectUploads) {
  const file = normalizeName(filePath);
  if (!file) return "";
  return sign ? signMediaAccess(file) : `/uploads/${file}`;
}

/** Absolute public URL via CDN when configured, else relative /uploads path. */
export function publicMediaUrl(filePath?: string | null) {
  if (!filePath) return undefined;
  const raw = String(filePath);
  // External non-upload URLs pass through unchanged
  if (/^https?:\/\//i.test(raw) && !/\/uploads\//i.test(raw)) return raw;

  const path = mediaUploadPath(raw, env.protectUploads);
  if (!path) return raw;
  if (!env.cdnBaseUrl) return path;
  return `${env.cdnBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Rewrite absolute or relative upload paths in API payloads */
export function withSignedMediaUrl(url?: string | null) {
  if (!url) return url || undefined;
  const raw = String(url);
  if (!raw.includes("/uploads/") && !/^uploads\//i.test(raw)) return raw;
  if (!env.protectUploads && !env.cdnBaseUrl) return raw;
  return publicMediaUrl(raw) || raw;
}
