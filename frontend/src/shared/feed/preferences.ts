export type FeedContentKey = "posts" | "jobs" | "events" | "civic" | "live";

export type FeedContentPrefs = Record<FeedContentKey, boolean>;

export const FEED_CONTENT_KEY = "akasavani_feed_content";

export const DEFAULT_FEED_CONTENT: FeedContentPrefs = {
  posts: true,
  jobs: true,
  events: true,
  civic: true,
  live: true,
};

export const FEED_CONTENT_OPTIONS: { key: FeedContentKey; label: string }[] = [
  { key: "posts", label: "News & posts" },
  { key: "jobs", label: "Jobs" },
  { key: "events", label: "Events" },
  { key: "civic", label: "Civic" },
  { key: "live", label: "Live & press meets" },
];

export function readFeedContentPrefs(): FeedContentPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_FEED_CONTENT };
  try {
    const raw = localStorage.getItem(FEED_CONTENT_KEY);
    if (!raw) return { ...DEFAULT_FEED_CONTENT };
    const parsed = JSON.parse(raw) as Partial<FeedContentPrefs>;
    return {
      posts: parsed.posts !== false,
      jobs: parsed.jobs !== false,
      events: parsed.events !== false,
      civic: parsed.civic !== false,
      live: parsed.live !== false,
    };
  } catch {
    return { ...DEFAULT_FEED_CONTENT };
  }
}

export function writeFeedContentPrefs(prefs: FeedContentPrefs) {
  localStorage.setItem(FEED_CONTENT_KEY, JSON.stringify(prefs));
  window.dispatchEvent(new Event("akasavani-feed-content"));
}
