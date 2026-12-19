/** Strip HMAC query params and keep a stable /uploads/<file> path when present. */
export function canonicalizeUploadRef(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const withoutQuery = trimmed.split("?")[0] || trimmed;
  const match = /\/uploads\/([A-Za-z0-9._-]+)$/i.exec(withoutQuery);
  if (match) return `/uploads/${match[1]}`;
  return trimmed;
}

export function isAllowedUploadRef(raw: string): boolean {
  const value = canonicalizeUploadRef(raw);
  if (/^\/uploads\/[A-Za-z0-9._-]+$/.test(value)) return true;
  return /^https?:\/\/.+/i.test(value);
}
