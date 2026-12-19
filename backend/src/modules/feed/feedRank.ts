export type FeedMode = "forYou" | "latest" | "following";

export type RankableFeedItem = {
  id?: unknown;
  authorId?: unknown;
  title?: unknown;
  body?: unknown;
  type?: unknown;
  sourceModule?: unknown;
  createdAt?: unknown;
  likeCount?: unknown;
  commentCount?: unknown;
  viewCount?: unknown;
  verifiedLocal?: unknown;
  civicStatus?: unknown;
  severity?: unknown;
  isOnAir?: unknown;
  location?: {
    village?: unknown;
    mandal?: unknown;
    district?: unknown;
  } | null;
  author?: {
    verified?: unknown;
    trustScore?: unknown;
  } | null;
};

export type RankContext = {
  asOfMs: number;
  village?: string;
  mandal?: string;
  followed: Set<string>;
  viewed: Set<string>;
  liked?: Set<string>;
  viewerId?: string;
  q?: string;
};

export const RANK_POST_CAP = 100;
export const RANK_MIXIN_CAP = 16;

export function parseFeedMode(raw: unknown): FeedMode {
  const value = String(raw || "").trim();
  if (value === "latest" || value === "following" || value === "forYou") return value;
  return "forYou";
}

function norm(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function hoursSince(createdAt: unknown, asOfMs: number) {
  const created = Date.parse(String(createdAt || ""));
  if (!Number.isFinite(created)) return 72;
  return Math.max(0, (asOfMs - created) / 3_600_000);
}

function logBoost(count: unknown, weight: number) {
  const n = Math.max(0, Number(count) || 0);
  return Math.log2(1 + n) * weight;
}

function searchBoost(item: RankableFeedItem, q?: string) {
  const needle = String(q || "")
    .trim()
    .toLowerCase();
  if (!needle) return 0;
  const title = String(item.title || "").toLowerCase();
  const body = String(item.body || "").toLowerCase();
  if (title === needle) return 48;
  if (title.includes(needle)) return 28;
  if (body.includes(needle)) return 12;
  return 4;
}

/** Higher score surfaces first on For you / Following / search. */
export function scoreFeedItem(item: RankableFeedItem, ctx: RankContext): number {
  const hours = hoursSince(item.createdAt, ctx.asOfMs);
  let score = 120 / (1 + hours / 8);

  const village = norm(item.location?.village);
  const mandal = norm(item.location?.mandal);
  if (ctx.village && village && village === norm(ctx.village)) score += 45;
  else if (ctx.mandal && mandal && mandal === norm(ctx.mandal)) score += 22;

  const authorId = String(item.authorId || "");
  if (authorId && ctx.followed.has(authorId)) score += 70;
  if (authorId && ctx.viewerId && authorId === ctx.viewerId) score += 8;

  if (item.verifiedLocal) score += 12;
  if (item.author?.verified) score += 10;
  score += Math.min(20, Math.max(0, Number(item.author?.trustScore) || 0) / 5);

  score += logBoost(item.likeCount, 8);
  score += logBoost(item.commentCount, 10);
  score += logBoost(item.viewCount, 3);

  const mod = String(item.sourceModule || "post");
  const type = String(item.type || "");
  const liveNow =
    item.isOnAir === true ||
    item.civicStatus === "live" ||
    type === "live" ||
    type === "press_meet";
  if (liveNow) score += 55;
  if (mod === "alert" || type === "alert") {
    score += 28;
    const severity = String(item.severity || "").toLowerCase();
    if (severity === "critical" || severity === "high") score += 18;
  }
  if (mod === "civic" || type === "civic") score += 8;

  const id = String(item.id || "");
  if (id && ctx.viewed.has(id)) score -= 35;
  if (id && ctx.liked?.has(id)) score -= 8;

  score += searchBoost(item, ctx.q);
  return score;
}

export function compareRanked(
  a: RankableFeedItem,
  b: RankableFeedItem,
  ctx: RankContext,
): number {
  const delta = scoreFeedItem(b, ctx) - scoreFeedItem(a, ctx);
  if (Math.abs(delta) > 0.0001) return delta;
  return +new Date(String(b.createdAt || 0)) - +new Date(String(a.createdAt || 0));
}

export function sanitizeFtsQuery(q: string): string {
  return q
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** ILIKE plus simple full-text when the query has letters or digits. */
export function appendTextSearch(
  clauses: string[],
  params: unknown[],
  q: string,
  columns: string[],
): void {
  const needle = q.trim();
  if (!needle || !columns.length) return;
  params.push(`%${needle}%`);
  const likeIdx = params.length;
  const like = columns.map((col) => `${col} ILIKE $${likeIdx}`).join(" OR ");
  const fts = sanitizeFtsQuery(needle);
  if (fts.length >= 2 && columns.length >= 1) {
    params.push(fts);
    const ftsIdx = params.length;
    const doc = columns.map((col) => `coalesce(${col}, '')`).join(` || ' ' || `);
    clauses.push(
      `(${like} OR to_tsvector('simple', ${doc}) @@ plainto_tsquery('simple', $${ftsIdx}))`,
    );
    return;
  }
  clauses.push(`(${like})`);
}
