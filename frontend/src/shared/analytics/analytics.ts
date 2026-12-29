import { isNativeShell } from "@/shared/native/nativePushToken";
import { apiBaseUrl } from "@/shared/utils/apiBase";

export type AnalyticsEventName =
  | "page_view"
  | "app_open"
  | "guest_place_set"
  | "data_saver_set"
  | "read_aloud"
  | "dictation_start"
  | "voice_post"
  | "ad_create"
  | "signin_prompt"
  | "signup_started"
  | "share_click"
  | "share_visit"
  | "push_permission"
  | "push_opened"
  | "app_link_opened";

type Props = Record<string, string | number | boolean | null>;
type QueuedEvent = { name: AnalyticsEventName; path: string; props?: Props; at: string };

const ANON_KEY = "akasavani_anon_id";
const SESSION_KEY = "akasavani_session_id";
const FLUSH_MS = 5000;
const BATCH_MAX = 25;
const QUEUE_MAX = 100;

let queue: QueuedEvent[] = [];
let flushTimer: number | null = null;
let accessToken: string | null = null;
let listening = false;

function randomId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function storedId(storage: Storage, key: string) {
  try {
    let id = storage.getItem(key);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = randomId();
      storage.setItem(key, id);
    }
    return id;
  } catch {
    return randomId();
  }
}

/** Device-level id that links guest visits to the account created on this device. */
export function anonymousId() {
  if (typeof window === "undefined") return "";
  return storedId(localStorage, ANON_KEY);
}

function platform(): "android" | "pwa" | "web" {
  if (isNativeShell()) return "android";
  if (window.matchMedia?.("(display-mode: standalone)").matches) return "pwa";
  return "web";
}

export function setAnalyticsToken(token: string | null) {
  accessToken = token;
}

function send(events: QueuedEvent[]) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return fetch(`${apiBaseUrl()}/analytics/events`, {
    method: "POST",
    headers,
    keepalive: true,
    body: JSON.stringify({
      anonId: anonymousId(),
      sessionId: storedId(sessionStorage, SESSION_KEY),
      platform: platform(),
      events,
    }),
  }).catch(() => undefined);
}

export function flushAnalytics() {
  if (flushTimer != null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  while (queue.length) {
    void send(queue.splice(0, BATCH_MAX));
  }
}

function listenForExit() {
  if (listening) return;
  listening = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAnalytics();
  });
  window.addEventListener("pagehide", flushAnalytics);
}

/** Queue a product event. Batched every few seconds and on tab hide; never throws. */
export function track(name: AnalyticsEventName, props?: Props) {
  if (typeof window === "undefined") return;
  listenForExit();
  queue.push({ name, path: window.location.pathname, props, at: new Date().toISOString() });
  if (queue.length > QUEUE_MAX) queue = queue.slice(-QUEUE_MAX);
  if (queue.length >= BATCH_MAX) {
    flushAnalytics();
    return;
  }
  if (flushTimer == null) {
    flushTimer = window.setTimeout(flushAnalytics, FLUSH_MS);
  }
}
