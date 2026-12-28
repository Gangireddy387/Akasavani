"use client";

import { Square, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { track } from "@/shared/analytics/analytics";
import { canSpeak, speak, speechLocale, stopSpeaking } from "./speech";

const STOP_OTHERS = "akasavani-read-aloud";

/** Reads a post out loud in the language its text is written in. */
export function ReadAloudButton({
  text,
  languageHint,
  locale,
  className = "",
}: {
  text: string;
  languageHint?: string | null;
  locale: Locale;
  className?: string;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [supported, setSupported] = useState(false);

  useEffect(() => setSupported(canSpeak()), []);

  useEffect(() => {
    if (!speaking) return;
    const onOther = () => setSpeaking(false);
    window.addEventListener(STOP_OTHERS, onOther);
    return () => {
      window.removeEventListener(STOP_OTHERS, onOther);
      void stopSpeaking();
    };
  }, [speaking]);

  if (!supported || !text.trim()) return null;

  async function toggle() {
    if (speaking) {
      setSpeaking(false);
      await stopSpeaking();
      return;
    }
    window.dispatchEvent(new Event(STOP_OTHERS));
    const lang = speechLocale(text, languageHint);
    setSpeaking(true);
    track("read_aloud", { lang });
    try {
      await speak(text, lang);
    } catch {
      window.alert(t(locale, "readAloudUnavailable"));
    } finally {
      setSpeaking(false);
    }
  }

  return (
    <button
      type="button"
      className={`read-aloud-btn ${speaking ? "is-speaking" : ""} ${className}`}
      onClick={() => void toggle()}
      aria-pressed={speaking}
      aria-label={speaking ? t(locale, "stopReading") : t(locale, "readAloud")}
    >
      {speaking ? <Square size={14} aria-hidden /> : <Volume2 size={15} aria-hidden />}
      <span>{speaking ? t(locale, "stopReading") : t(locale, "readAloud")}</span>
    </button>
  );
}
