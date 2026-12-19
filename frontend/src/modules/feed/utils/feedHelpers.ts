import type { Post } from "@/shared/services/api-client";
import type { FeedContentPrefs } from "@/shared/feed/preferences";

/** Start background page fetch when this many slides remain (incl. current). */
export const FEED_PREFETCH_REMAINING = 8;

export const postTypes = [
  { value: "news", label: "News" },
  { value: "incident", label: "Incident" },
  { value: "general", label: "General" },
  { value: "civic", label: "Civic" },
];

export type FeedScope = "district" | "mandal" | "all";
export type FeedMode = "forYou" | "latest" | "following";
export const FEED_MODE_KEY = "akasavani_feed_mode";
export type ComposeMode = "update" | "photo" | "video" | "live" | "press_meet";

export const FEED_SCOPE_KEY = "akasavani_feed_scope";
export const LIVE_MAX_MS = 10 * 60_000;

export function readFeedScope(): FeedScope {
  if (typeof window === "undefined") return "district";
  const saved = localStorage.getItem(FEED_SCOPE_KEY);
  if (saved === "district" || saved === "mandal" || saved === "all") return saved;
  return "district";
}

export function readFeedMode(): FeedMode {
  if (typeof window === "undefined") return "forYou";
  const saved = localStorage.getItem(FEED_MODE_KEY);
  if (saved === "forYou" || saved === "latest" || saved === "following") return saved;
  return "forYou";
}

export function dedupePostsById(posts: Post[]) {
  const seen = new Set<string>();
  const out: Post[] = [];
  for (const post of posts) {
    if (!post?.id || seen.has(post.id)) continue;
    seen.add(post.id);
    out.push(post);
  }
  return out;
}

export function filterFeedPosts(posts: Post[], prefs: FeedContentPrefs) {
  return dedupePostsById(posts).filter((post) => {
    const mod = post.sourceModule || "post";
    if (mod === "job") return prefs.jobs;
    if (mod === "event") return prefs.events;
    if (mod === "civic") return prefs.civic;
    if (mod === "alert" || post.type === "alert") return prefs.alerts !== false;
    if (mod === "classified" || post.type === "classified") {
      return prefs.classifieds !== false;
    }
    if (
      mod === "live" ||
      post.type === "live" ||
      post.type === "press_meet"
    ) {
      return prefs.live !== false;
    }
    return prefs.posts;
  });
}

export function toLocalInputValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function defaultScheduleLocal() {
  return toLocalInputValue(new Date(Date.now() + 10 * 60 * 1000));
}

export function isMobileFeed() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
}

export function isGridFeed() {
  return typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;
}