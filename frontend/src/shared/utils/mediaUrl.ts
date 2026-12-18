/**
 * Resolve /uploads paths for <img>/<video>.
 * Prefers NEXT_PUBLIC_CDN_URL when set; otherwise API origin.
 * Absolute / blob / data URLs pass through (API may already CDN-rewrite).
 */
export function resolveMediaUrl(url?: string | null): string {
  if (!url) return "";
  if (
    /^https?:\/\//i.test(url) ||
    url.startsWith("blob:") ||
    url.startsWith("data:")
  ) {
    return url;
  }

  const path = url.startsWith("/") ? url : `/${url}`;
  const cdn = (process.env.NEXT_PUBLIC_CDN_URL || "").trim().replace(/\/$/, "");
  if (cdn && /\/uploads\//i.test(path)) {
    return `${cdn}${path}`;
  }

  const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api").replace(
    /\/api\/?$/,
    "",
  );
  return `${base}${path}`;
}
