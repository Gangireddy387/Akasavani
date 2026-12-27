"use client";

import { useEffect, useRef, useState } from "react";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import {
  candidateTimes,
  closeFrameSource,
  drawFrame,
  frameDuration,
  openFrameSource,
  seek,
} from "../utils/videoFrames";

const FRAME_COUNT = 6;

type Frame = { time: number; url: string };

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function VideoThumbnailPicker({
  locale,
  src,
  value,
  onChange,
}: {
  locale: Locale;
  src: string;
  value: string;
  onChange: (dataUrl: string) => void;
}) {
  const [frames, setFrames] = useState<Frame[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [duration, setDuration] = useState(0);
  const [selectedTime, setSelectedTime] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  const scrubBusy = useRef(false);
  const scrubPending = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setFrames([]);
    setStatus("loading");
    setDuration(0);
    (async () => {
      let video: HTMLVideoElement | null = null;
      const picked: Frame[] = [];
      try {
        video = await openFrameSource(src);
        if (cancelled) return;
        videoRef.current = video;
        const total = frameDuration(video);
        setDuration(total);
        for (const time of candidateTimes(total, FRAME_COUNT)) {
          await seek(video, time);
          if (cancelled) return;
          const frame = { time, url: drawFrame(video) };
          picked.push(frame);
          setFrames([...picked]);
          if (picked.length === 1) {
            setSelectedTime(time);
            onChangeRef.current(frame.url);
          }
        }
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus(picked.length ? "ready" : "error");
      } finally {
        if (cancelled && video) closeFrameSource(video);
      }
    })();
    return () => {
      cancelled = true;
      if (videoRef.current) closeFrameSource(videoRef.current);
      videoRef.current = null;
    };
  }, [src]);

  async function scrubTo(time: number) {
    setSelectedTime(time);
    scrubPending.current = time;
    if (scrubBusy.current) return;
    scrubBusy.current = true;
    try {
      // Latest position wins so fast drags don't queue up seeks
      while (scrubPending.current != null) {
        const next = scrubPending.current;
        scrubPending.current = null;
        const video = videoRef.current;
        if (!video) break;
        await seek(video, next);
        onChangeRef.current(drawFrame(video));
      }
    } catch {
      /* keep the last good frame */
    } finally {
      scrubBusy.current = false;
    }
  }

  const loading = status === "loading";
  const hint =
    status === "error"
      ? t(locale, "videoThumbnailFailed")
      : loading && !frames.length
        ? t(locale, "videoThumbnailLoading")
        : t(locale, "videoThumbnailHint");

  return (
    <div className="video-thumb-picker">
      <div className="video-thumb-head">
        <div className="video-thumb-current">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" />
          ) : (
            <span className={`video-thumb-placeholder ${loading ? "is-loading" : ""}`} aria-hidden />
          )}
          {value && <span className="video-thumb-badge">{t(locale, "videoCover")}</span>}
        </div>
        <div className="video-thumb-copy">
          <p className="video-thumb-title">{t(locale, "videoThumbnail")}</p>
          <p className="video-thumb-hint" aria-live="polite">
            {hint}
          </p>
        </div>
      </div>

      {status !== "error" && (
        <>
          <div
            className="video-thumb-strip"
            role="radiogroup"
            aria-label={t(locale, "videoThumbnailFrames")}
          >
            {frames.map((frame) => {
              const selected = Math.abs(frame.time - selectedTime) < 0.01;
              return (
                <button
                  key={frame.time}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={tf(locale, "videoFrameAt", { time: clock(frame.time) })}
                  className={`video-thumb-frame ${selected ? "is-selected" : ""}`}
                  onClick={() => {
                    setSelectedTime(frame.time);
                    onChange(frame.url);
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={frame.url} alt="" />
                </button>
              );
            })}
            {loading &&
              Array.from({ length: Math.max(0, FRAME_COUNT - frames.length) }, (_, i) => (
                <span key={`ph-${i}`} className="video-thumb-frame is-placeholder" aria-hidden />
              ))}
          </div>

          {duration > 1.5 && (
            <label className="video-thumb-scrub">
              <span className="video-thumb-scrub-label">
                <span>{t(locale, "videoThumbnailExact")}</span>
                <span className="video-thumb-time">{clock(selectedTime)}</span>
              </span>
              <input
                type="range"
                min={0}
                max={duration}
                step={0.1}
                value={Math.min(selectedTime, duration)}
                disabled={loading}
                onChange={(e) => void scrubTo(Number(e.target.value))}
              />
            </label>
          )}
        </>
      )}
    </div>
  );
}
