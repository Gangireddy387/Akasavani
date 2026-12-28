"use client";

import { Mic, Square, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

const MAX_SECONDS = 180;

function recorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const mime of ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

function extFor(mime: string) {
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

/** Record a short voice note (up to 3 minutes) to attach to a post. */
export function VoiceRecorder({
  locale,
  file,
  onChange,
}: {
  locale: Locale;
  file: File | null;
  onChange: (file: File | null) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const supported = typeof window !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  if (!supported) return null;

  function stop() {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    setRecording(false);
  }

  async function start() {
    setError("");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(t(locale, "micDenied"));
      return;
    }
    const mime = recorderMime();
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32_000 } : undefined);
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      const type = recorder.mimeType || mime || "audio/webm";
      const blob = new Blob(chunks, { type });
      const length = Math.round((Date.now() - startedAt) / 1000);
      setSeconds(length);
      if (blob.size) {
        onChange(new File([blob], `voice-${Date.now()}.${extFor(type)}`, { type: type.split(";")[0] }));
      }
    };
    recorderRef.current = recorder;
    recorder.start(1000);
    setSeconds(0);
    setRecording(true);
    timerRef.current = window.setInterval(() => {
      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_SECONDS) {
        setError(t(locale, "voiceTooLong"));
        stop();
      }
    }, 500);
  }

  return (
    <div className="voice-recorder">
      <div className="voice-recorder-row">
        {recording ? (
          <button type="button" className="voice-rec-btn is-recording" onClick={stop}>
            <Square size={14} aria-hidden />
            <span>{t(locale, "stopRecording")}</span>
          </button>
        ) : (
          <button type="button" className="voice-rec-btn" onClick={() => void start()}>
            <Mic size={15} aria-hidden />
            <span>{file ? t(locale, "recordVoice") : t(locale, "voiceNote")}</span>
          </button>
        )}
        {recording && (
          <span className="meta voice-rec-time" aria-live="polite">
            {tf(locale, "recordingVoice", { seconds })}
          </span>
        )}
        {!recording && file && (
          <>
            <span className="meta">{tf(locale, "voiceNoteAttached", { seconds })}</span>
            <button
              type="button"
              className="voice-rec-remove"
              onClick={() => onChange(null)}
              aria-label={t(locale, "removeVoice")}
              title={t(locale, "removeVoice")}
            >
              <Trash2 size={15} aria-hidden />
            </button>
          </>
        )}
      </div>
      {!recording && preview && <audio className="voice-rec-preview" src={preview} controls preload="metadata" />}
      {error && <p className="meta voice-rec-error">{error}</p>}
    </div>
  );
}
