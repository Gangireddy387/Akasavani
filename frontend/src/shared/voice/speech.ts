"use client";

import type { Locale } from "@/shared/types/models";
import { isNativeShell } from "@/shared/native/nativePushToken";

const BCP47: Record<Locale, string> = {
  en: "en-IN",
  te: "te-IN",
  hi: "hi-IN",
  ta: "ta-IN",
  kn: "kn-IN",
  mr: "mr-IN",
  bn: "bn-IN",
};

export function bcp47(locale: Locale): string {
  return BCP47[locale] || "en-IN";
}

const SCRIPTS: [RegExp, Locale][] = [
  [/[\u0C00-\u0C7F]/g, "te"],
  [/[\u0B80-\u0BFF]/g, "ta"],
  [/[\u0C80-\u0CFF]/g, "kn"],
  [/[\u0980-\u09FF]/g, "bn"],
  [/[\u0900-\u097F]/g, "hi"],
];

/**
 * Pick a speech voice from the text's script. Devanagari is shared by Hindi
 * and Marathi, so the post's language decides between them.
 */
export function speechLocale(text: string, hint?: string | null): Locale {
  let best: Locale = "en";
  let bestCount = 0;
  for (const [re, locale] of SCRIPTS) {
    const count = text.match(re)?.length || 0;
    if (count > bestCount) {
      best = locale;
      bestCount = count;
    }
  }
  if (best === "hi" && hint === "mr") return "mr";
  return best;
}

type NativeTts = {
  speak: (opts: { text: string; lang: string; rate?: number; category?: string }) => Promise<void>;
  stop: () => Promise<void>;
};

async function nativeTts(): Promise<NativeTts | null> {
  if (!isNativeShell()) return null;
  try {
    const mod = await import("@capacitor-community/text-to-speech");
    return mod.TextToSpeech as unknown as NativeTts;
  } catch {
    return null;
  }
}

export function canSpeak(): boolean {
  return isNativeShell() || (typeof window !== "undefined" && "speechSynthesis" in window);
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  const base = lang.split("-")[0];
  return (
    voices.find((v) => v.lang.replace("_", "-") === lang) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(base))
  );
}

/** Speak text aloud; resolves when finished or stopped. */
export async function speak(text: string, locale: Locale): Promise<void> {
  const lang = bcp47(locale);
  const native = await nativeTts();
  if (native) {
    await native.speak({ text, lang, rate: 0.95, category: "playback" });
    return;
  }
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    throw new Error("unsupported");
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  await new Promise<void>((resolve, reject) => {
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.rate = 0.95;
    const voice = pickVoice(lang);
    if (voice) utter.voice = voice;
    utter.onend = () => resolve();
    utter.onerror = (e) => (e.error === "interrupted" || e.error === "canceled" ? resolve() : reject(e));
    synth.speak(utter);
  });
}

export async function stopSpeaking(): Promise<void> {
  const native = await nativeTts();
  if (native) {
    await native.stop().catch(() => undefined);
    return;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

type RecognitionResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};
type BrowserRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function browserRecognition(): (new () => BrowserRecognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserRecognition;
    webkitSpeechRecognition?: new () => BrowserRecognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function canDictate(): boolean {
  return isNativeShell() || Boolean(browserRecognition());
}

/**
 * Voice typing. Calls onText with each finished phrase; returns a stop function.
 * Android uses the system recogniser (works offline when the language pack is installed).
 */
export async function startDictation(opts: {
  locale: Locale;
  onText: (text: string) => void;
  onEnd: () => void;
  onError: (reason: "denied" | "unsupported" | "failed") => void;
}): Promise<() => void> {
  const lang = bcp47(opts.locale);

  if (isNativeShell()) {
    try {
      const { SpeechRecognition } = await import("@capacitor-community/speech-recognition");
      const { available } = await SpeechRecognition.available();
      if (!available) {
        opts.onError("unsupported");
        opts.onEnd();
        return () => undefined;
      }
      const perm = await SpeechRecognition.requestPermissions();
      if (perm.speechRecognition !== "granted") {
        opts.onError("denied");
        opts.onEnd();
        return () => undefined;
      }
      const result = await SpeechRecognition.start({
        language: lang,
        maxResults: 1,
        partialResults: false,
        popup: true,
      });
      const text = result?.matches?.[0];
      if (text) opts.onText(text);
    } catch {
      opts.onError("failed");
    }
    opts.onEnd();
    return () => {
      void import("@capacitor-community/speech-recognition").then(({ SpeechRecognition }) =>
        SpeechRecognition.stop().catch(() => undefined),
      );
    };
  }

  const Recognition = browserRecognition();
  if (!Recognition) {
    opts.onError("unsupported");
    opts.onEnd();
    return () => undefined;
  }
  const rec = new Recognition();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = false;
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal && res[0].transcript.trim()) opts.onText(res[0].transcript.trim());
    }
  };
  rec.onerror = (e) => {
    opts.onError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "denied" : "failed");
  };
  rec.onend = () => opts.onEnd();
  rec.start();
  return () => rec.stop();
}
