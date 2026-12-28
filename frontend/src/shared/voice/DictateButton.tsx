"use client";

import { Mic, MicOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { track } from "@/shared/analytics/analytics";
import { canDictate, startDictation } from "./speech";

/** Mic button that types what you say into a field (in the app language). */
export function DictateButton({
  locale,
  onText,
}: {
  locale: Locale;
  onText: (text: string) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const stopRef = useRef<(() => void) | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  useEffect(() => setSupported(canDictate()), []);
  useEffect(() => () => stopRef.current?.(), []);

  if (!supported) return null;

  async function toggle() {
    if (listening) {
      stopRef.current?.();
      setListening(false);
      return;
    }
    setMessage("");
    setListening(true);
    track("dictation_start", { locale });
    stopRef.current = await startDictation({
      locale,
      onText: (text) => onTextRef.current(text),
      onEnd: () => setListening(false),
      onError: (reason) =>
        setMessage(
          reason === "denied"
            ? t(locale, "micDenied")
            : reason === "unsupported"
              ? t(locale, "dictateUnavailable")
              : "",
        ),
    });
  }

  return (
    <span className="dictate-wrap">
      <button
        type="button"
        className={`dictate-btn ${listening ? "is-listening" : ""}`}
        onClick={() => void toggle()}
        aria-pressed={listening}
      >
        {listening ? <MicOff size={15} aria-hidden /> : <Mic size={15} aria-hidden />}
        <span>{listening ? t(locale, "dictateStop") : t(locale, "dictate")}</span>
      </button>
      {listening && <span className="meta dictate-status">{t(locale, "dictateListening")}</span>}
      {message && <span className="meta dictate-status">{message}</span>}
    </span>
  );
}
