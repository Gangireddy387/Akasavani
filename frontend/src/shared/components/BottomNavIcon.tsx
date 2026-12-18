"use client";

import { useState } from "react";

/**
 * Footer / mobile nav icons.
 * Uses <img data-uri> so icons never collapse (unlike inline SVG + height:auto).
 */
const ICONS: Record<string, string> = {
  feed:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.4" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg>`
    ),
  messages:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16v10H9l-5 3.5V6z"/><path d="M8 10h8M8 13h5"/></svg>`
    ),
  circles:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2"><circle cx="9" cy="10" r="3"/><circle cx="16" cy="10" r="3"/><path d="M3.5 19c.8-2.3 2.7-3.5 5.5-3.5s4.7 1.2 5.5 3.5M12.5 19c.5-1.5 1.6-2.4 3.5-2.4 2 0 3.3.9 4 2.4"/></svg>`
    ),
  radio:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="14" r="2.3"/><path d="M7 14a5 5 0 0 1 10 0M4.5 14a7.5 7.5 0 0 1 15 0M12 5.5v4"/><circle cx="12" cy="4.5" r="1.1" fill="#0a3540" stroke="none"/></svg>`
    ),
  jobs:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2"><rect x="3.5" y="8" width="17" height="11" rx="2"/><path d="M9 8V6.5A1.5 1.5 0 0 1 10.5 5h3A1.5 1.5 0 0 1 15 6.5V8M3.5 13h17"/></svg>`
    ),
  events:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2"><rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M8 3.8v3M16 3.8v3M4 10.5h16M9 14.5h2M13 14.5h2"/></svg>`
    ),
  civic:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2" stroke-linejoin="round"><path d="M4 20h16M6 20V11l6-5 6 5v9M10 20v-4h4v4"/></svg>`
    ),
  alerts:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2" stroke-linejoin="round"><path d="M12 4 20 19H4L12 4z"/><path d="M12 10v4M12 16.5h.01"/></svg>`
    ),
  classifieds:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2"><path d="M4 7h16v12H4z"/><path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h5A1.5 1.5 0 0 1 16 5.5V7M9 12h6"/></svg>`
    ),
  admin:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2"><path d="M12 3.5 19 6.2v5.2c0 4.3-2.9 7.3-7 8.6-4.1-1.3-7-4.3-7-8.6V6.2L12 3.5z"/><path d="M9.2 12.1 11 13.9l3.8-3.8"/></svg>`
    ),
  studio:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2"><rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 10l5-2.5v9L15 14"/></svg>`
    ),
  profile:
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0a3540" stroke-width="2.2"><circle cx="12" cy="9" r="3.3"/><path d="M5 19c1.2-3 3.5-4.5 7-4.5s5.8 1.5 7 4.5"/></svg>`
    ),
};

const FALLBACK: Record<string, string> = {
  feed: "☰",
  messages: "✉",
  circles: "⚭",
  radio: "◎",
  jobs: "▣",
  events: "▦",
  civic: "⌂",
  alerts: "!",
  classifieds: "▣",
  admin: "◈",
  studio: "▶",
  profile: "☺",
};

export function BottomNavIcon({
  name,
  active = false,
}: {
  name: string;
  active?: boolean;
}) {
  const src = ICONS[name];
  const [broken, setBroken] = useState(false);

  if (!src || broken) {
    return (
      <span className={`bn-char bn-text ${active ? "is-active" : ""}`} aria-hidden>
        {FALLBACK[name] || "•"}
      </span>
    );
  }

  return (
    <span className={`bn-char ${active ? "is-active" : ""}`} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="bn-img"
        src={src}
        alt=""
        width={22}
        height={22}
        draggable={false}
        onError={() => setBroken(true)}
      />
    </span>
  );
}
