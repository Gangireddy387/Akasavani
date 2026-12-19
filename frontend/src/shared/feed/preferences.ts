export type FeedContentKey =
  | "posts"
  | "jobs"
  | "events"
  | "civic"
  | "live"
  | "alerts"
  | "classifieds";

export type FeedContentPrefs = Record<FeedContentKey, boolean>;

const FEED_CONTENT_KEY = "akasavani_feed_content";

const DEFAULT_FEED_CONTENT: FeedContentPrefs = {
  posts: true,
  jobs: true,
  events: true,
  civic: true,
  live: true,
  alerts: true,
  classifieds: true,
};

export const FEED_CONTENT_OPTIONS: { key: FeedContentKey; label: string }[] = [
  { key: "posts", label: "News & posts" },
  { key: "jobs", label: "Jobs" },
  { key: "events", label: "Events" },
  { key: "civic", label: "Civic" },
  { key: "live", label: "Live & press meets" },
  { key: "alerts", label: "Alerts" },
  { key: "classifieds", label: "Classifieds" },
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
      alerts: parsed.alerts !== false,
      classifieds: parsed.classifieds !== false,
    };
  } catch {
    return { ...DEFAULT_FEED_CONTENT };
  }
}

export function writeFeedContentPrefs(prefs: FeedContentPrefs) {
  localStorage.setItem(FEED_CONTENT_KEY, JSON.stringify(prefs));
  window.dispatchEvent(new Event("akasavani-feed-content"));
}
