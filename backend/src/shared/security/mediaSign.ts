import crypto from "crypto";
import { env } from "../../config/env.js";

function normalizeName(filePath: string) {
  return String(filePath || "")
    .replace(/^\/uploads\//i, "")
    .replace(/^uploads\//i, "")
    .split("?")[0]
    .replace(/\\/g, "/")
    .split("/")
    .pop() || "";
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

/** Rewrite absolute or relative upload paths in API payloads */
export function withSignedMediaUrl(url?: string | null) {
  if (!url) return url || undefined;
  const raw = String(url);
  if (!raw.includes("/uploads/")) return raw;
  if (!env.protectUploads) return raw;
  const name = normalizeName(raw);
  if (!name) return raw;
  const signed = signMediaAccess(name);
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      return `${u.origin}${signed}`;
    } catch {
      return signed;
    }
  }
  return signed;
}
