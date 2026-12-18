/** Parse JWT-style expires strings (e.g. 15m, 2h, 30d) to seconds for denylist TTL. */
export function parseExpiresInToSec(raw: string): number {
  const s = raw.trim();
  const m = /^(\d+)\s*([smhd])$/i.exec(s);
  if (!m) {
    const n = Number(s);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
    return 3600;
  }
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  const mult =
    unit === "s" ? 1 : unit === "m" ? 60 : unit === "h" ? 3600 : 86400;
  return Math.max(1, Math.floor(n * mult));
}