"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { SafeImage } from "@/shared/components/ui/SafeImage";
import { useDataSaver } from "@/shared/media/dataSaver";

export function LiveReplay({ src, poster }: { src: string; poster?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const { locale } = useAuth();
  const dataSaver = useDataSaver();

  function togglePlay() {
    const el = ref.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  }

  return (
    <>
      {poster && (
        <SafeImage src={poster} alt="" fill className="w2-photo-backdrop" sizes="100vw" />
      )}
      <video
        ref={ref}
        className="w2-cover-video"
        src={src}
        poster={poster || undefined}
        playsInline
        preload={poster || dataSaver ? "none" : "metadata"}
        muted={muted}
        onClick={togglePlay}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <button
        type="button"
        className={`w2-live-play ${playing ? "is-playing" : ""}`}
        onClick={togglePlay}
        aria-label={playing ? t(locale, "pause") : t(locale, "play")}
      >
        {playing ? (
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M8 5.5v13l11-6.5-11-6.5z" />
          </svg>
        )}
      </button>
      <button
        type="button"
        className={`w2-live-unmute ${muted ? "" : "is-on"}`}
        onClick={() => setMuted((value) => !value)}
        aria-pressed={!muted}
      >
        <span className="w2-live-unmute-icon" aria-hidden>
          {muted ? (
            <svg viewBox="0 0 24 24">
              <path d="M4 9v6h3.2L12 19V5L7.2 9H4z" />
              <path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24">
              <path d="M4 9v6h3.2L12 19V5L7.2 9H4z" />
              <path d="M16 8.2a5 5 0 0 1 0 7.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          )}
        </span>
        {muted ? t(locale, "tapForSound") : t(locale, "mute")}
      </button>
    </>
  );
}
