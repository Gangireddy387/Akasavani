import { createHash } from "crypto";
import { env } from "../../config/env.js";
import { cacheDeleteByPrefix, cacheGetJson, cacheSetJson } from "./redis.js";

export type FeedCachePayload = {
  posts: Record<string, unknown>[];
  nextCursor: string | null;
  hasMore: boolean;
};

function norm(v: unknown) {
  return typeof v === "string" && v.trim() ? v.trim().toLowerCase() : "all";
}

function qHash(q: unknown) {
  if (typeof q !== "string" || !q.trim()) return "0";
  return createHash("sha1").update(q.trim().toLowerCase()).digest("hex").slice(0, 10);
}

/** Shared district feed page key (no user id — viewer state overlaid after). */
export function feedCacheKey(input: {
  district?: unknown;
  mandal?: unknown;
  type?: unknown;
  circleId?: unknown;
  q?: unknown;
  cursor?: unknown;
  limit: number;
}): string {
  const cursor =
    typeof input.cursor === "string" && input.cursor.trim()
      ? input.cursor.trim()
      : "0";
  return [
    "feed:v3",
    `d:${norm(input.district)}`,
    `m:${norm(input.mandal)}`,
    `t:${norm(input.type)}`,
    `c:${norm(input.circleId)}`,
    `q:${qHash(input.q)}`,
    `cur:${cursor}`,
    `lim:${input.limit}`,
  ].join(":");
}

export async function getCachedFeed(
  key: string,
): Promise<FeedCachePayload | null> {
  return cacheGetJson<FeedCachePayload>(key);
}

export async function setCachedFeed(
  key: string,
  payload: FeedCachePayload,
): Promise<void> {
  await cacheSetJson(key, payload, env.feedCacheTtlSec);
}

/** Drop cached pages for a locality (or all feeds when district missing). */
export async function invalidateFeedCache(district?: string | null): Promise<void> {
  if (district && district.trim()) {
    const d = district.trim().toLowerCase();
    await cacheDeleteByPrefix(`feed:v3:d:${d}:`);
    await cacheDeleteByPrefix(`feed:v2:d:${d}:`);
    await cacheDeleteByPrefix(`feed:v1:d:${d}:`);
    return;
  }
  await cacheDeleteByPrefix("feed:v3:");
  await cacheDeleteByPrefix("feed:v2:");
  await cacheDeleteByPrefix("feed:v1:");
}

/** Strip viewer-only fields before writing the shared cache. */
export function toPublicFeedPosts(
  posts: Record<string, unknown>[],
): Record<string, unknown>[] {
  return posts.map((post) => ({
    ...post,
    likedByMe: false,
    likedFrom: null,
    reportedByMe: false,
    reportedFrom: null,
    myJoinStatus: null,
  }));
}
