/**
 * Resolve /uploads paths for <img>/<video>/next/image.
 * Prefers NEXT_PUBLIC_CDN_URL when set; otherwise keeps /uploads on the page origin.
 * Absolute URLs must pass the hostname allowlist (XSS hardening).
 */

import { apiOrigin as resolvedApiOrigin } from "@/shared/utils/apiBase";

function apiOrigin(): string {
  return resolvedApiOrigin();
}

function cdnOrigin(): string {
  return (process.env.NEXT_PUBLIC_CDN_URL || "").trim().replace(/\/$/, "");
}

function extraAllowedHosts(): string[] {
  return (process.env.NEXT_PUBLIC_MEDIA_HOSTS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function hostAllowed(hostname: string): boolean {
  const host = hostname.toLowerCase();
  const allowed = new Set<string>();

  try {
    allowed.add(new URL(apiOrigin()).hostname.toLowerCase());
  } catch {
    /* ignore */
  }
  const cdn = cdnOrigin();
  if (cdn) {
    try {
      allowed.add(new URL(cdn).hostname.toLowerCase());
    } catch {
      /* ignore */
    }
  }
  for (const h of extraAllowedHosts()) allowed.add(h);

  // Local / docker defaults
  allowed.add("localhost");
  allowed.add("127.0.0.1");

  if (allowed.has(host)) return true;
  // Allow subdomains of configured CDN/API hosts when explicitly listed as parent
  for (const a of allowed) {
    if (a.startsWith("*.") && host.endsWith(a.slice(1))) return true;
  }
  return false;
}

/** True when URL is safe to render as media src. */
export function isAllowedMediaUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith("blob:") || url.startsWith("data:image/")) return true;
  if (url.startsWith("/uploads/")) return true;
  if (/^https?:\/\//i.test(url)) {
    try {
      const u = new URL(url);
      if (u.protocol !== "http:" && u.protocol !== "https:") return false;
      return hostAllowed(u.hostname);
    } catch {
      return false;
    }
  }
  return false;
}

function localUploadPath(url: string): string | null {
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const parsed = new URL(url);
    if (!parsed.pathname.startsWith("/uploads/")) return null;
    if (!hostAllowed(parsed.hostname)) return null;
    const pageHost =
      typeof window !== "undefined" ? window.location.hostname.toLowerCase() : "";
    const host = parsed.hostname.toLowerCase();
    const localHost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === pageHost ||
      host === new URL(apiOrigin()).hostname.toLowerCase();
    if (!localHost || cdnOrigin()) return null;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

export function resolveMediaUrl(url?: string | null): string {
  if (!url) return "";
  if (url.startsWith("blob:") || url.startsWith("data:")) {
    return isAllowedMediaUrl(url) ? url : "";
  }
  if (/^https?:\/\//i.test(url)) {
    if (!isAllowedMediaUrl(url)) return "";
    return localUploadPath(url) || url;
  }

  const path = url.startsWith("/") ? url : `/${url}`;
  if (!path.startsWith("/uploads/")) {
    // Non-upload relative paths are not media we serve
    return "";
  }

  const cdn = cdnOrigin();
  if (cdn) {
    const absolute = `${cdn}${path}`;
    return isAllowedMediaUrl(absolute) ? absolute : "";
  }

  // Keep uploads on the page origin. Local HTTPS serves them through /uploads.
  return isAllowedMediaUrl(path) ? path : "";
}
