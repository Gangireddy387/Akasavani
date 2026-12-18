/** Browser Notification API helpers (in-app + background tab alerts). */

const PREF_KEY = "akasavani_notify";

export type NotifyPref = "default" | "granted" | "denied";

export function getNotifyPref(): NotifyPref {
  if (typeof window === "undefined" || !("Notification" in window)) return "denied";
  try {
    const stored = localStorage.getItem(PREF_KEY);
    if (stored === "denied") return "denied";
  } catch {
    /* ignore */
  }
  return Notification.permission as NotifyPref;
}

export function isNotifyEnabled(): boolean {
  return getNotifyPref() === "granted";
}

export async function requestNotifyPermission(): Promise<NotifyPref> {
  if (typeof window === "undefined" || !("Notification" in window)) return "denied";
  try {
    const result = await Notification.requestPermission();
    localStorage.setItem(PREF_KEY, result === "granted" ? "granted" : "denied");
    return result as NotifyPref;
  } catch {
    return "denied";
  }
}

export function disableNotifyPreference() {
  try {
    localStorage.setItem(PREF_KEY, "denied");
  } catch {
    /* ignore */
  }
}

export function enableNotifyPreference() {
  try {
    localStorage.setItem(PREF_KEY, "granted");
  } catch {
    /* ignore */
  }
}

type NotifyOpts = {
  title: string;
  body?: string;
  tag?: string;
  href?: string;
  /** Show even when the tab is focused (default: only when hidden) */
  force?: boolean;
};

/** Show a system notification when the tab is backgrounded (or force). */
export function showBrowserNotification(opts: NotifyOpts) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    if (localStorage.getItem(PREF_KEY) === "denied") return;
  } catch {
    /* ignore */
  }
  if (!opts.force && !document.hidden) return;

  try {
    const n = new Notification(opts.title, {
      body: opts.body,
      tag: opts.tag || "akasavani",
      icon: "/brand-logo.svg",
      badge: "/brand-logo.svg",
    });
    n.onclick = () => {
      window.focus();
      if (opts.href) {
        window.location.assign(opts.href);
      }
      n.close();
    };
    window.setTimeout(() => n.close(), 12000);
  } catch {
    /* unsupported / blocked */
  }
}
