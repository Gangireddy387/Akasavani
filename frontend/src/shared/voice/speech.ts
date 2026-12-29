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
  isLanguageSupported?: (opts: { lang: string }) => Promise<{ supported: boolean }>;
};

type DeviceTts = {
  available: () => boolean;
  speak: (text: string, lang: string, callbackId: string) => void;
  stop: () => void;
};

function errorText(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) return String((err as { message: unknown }).message);
  return String(err ?? "");
}

function deviceTts(): DeviceTts | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as { AkasavaniNativeTts?: DeviceTts }).AkasavaniNativeTts;
  return bridge && typeof bridge.speak === "function" ? bridge : null;
}

async function nativePluginReady(name: string): Promise<boolean> {
  if (!isNativeShell()) return false;
  try {
    const { Capacitor } = await import("@capacitor/core");
    return Capacitor.isPluginAvailable(name);
  } catch {
    return false;
  }
}

async function nativeTts(): Promise<NativeTts | null> {
  if (!(await nativePluginReady("TextToSpeech"))) return null;
  try {
    const mod = await import("@capacitor-community/text-to-speech");
    return mod.TextToSpeech as unknown as NativeTts;
  } catch {
    return null;
  }
}

export function canSpeak(): boolean {
  if (typeof window === "undefined") return false;
  return isNativeShell() || Boolean(deviceTts()) || "speechSynthesis" in window;
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  const base = lang.split("-")[0];
  return (
    voices.find((v) => v.lang.replace("_", "-") === lang) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(base))
  );
}

async function speakLangs(native: NativeTts, lang: string): Promise<string[]> {
  const wanted = [lang, lang.split("-")[0], "en-IN", "en-US"].filter(
    (value, index, all) => value && all.indexOf(value) === index,
  );
  if (!native.isLanguageSupported) return wanted;
  const supported: string[] = [];
  for (const candidate of wanted) {
    try {
      if ((await native.isLanguageSupported({ lang: candidate })).supported) supported.push(candidate);
    } catch {
      /* plugin missing the check: try the language anyway */
      supported.push(candidate);
    }
  }
  return supported.length ? supported : wanted;
}

async function speakWithPlugin(native: NativeTts, text: string, lang: string): Promise<void> {
  const langs = await speakLangs(native, lang);
  let lastError: unknown;
  for (const candidate of langs) {
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        await native.speak({ text, lang: candidate, rate: 0.95, category: "playback" });
        return;
      } catch (err) {
        lastError = err;
        const message = errorText(err).toLowerCase();
        if (message.includes("not yet initialized") || message.includes("unavailable")) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          continue;
        }
        break;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("unsupported");
}

function speakWithDevice(bridge: DeviceTts, text: string, lang: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const callbackId = `tts-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const finish = (ok: boolean) => {
      const current = window as unknown as { __akasavaniNativeTtsResult?: (id: string, ok: boolean) => void };
      if (current.__akasavaniNativeTtsResult === onResult) delete current.__akasavaniNativeTtsResult;
      if (ok) resolve();
      else reject(new Error("unsupported"));
    };
    const onResult = (id: string, ok: boolean) => {
      if (id === callbackId) finish(ok);
    };
    (window as unknown as { __akasavaniNativeTtsResult?: (id: string, ok: boolean) => void }).__akasavaniNativeTtsResult =
      onResult;
    try {
      bridge.speak(text, lang, callbackId);
    } catch (err) {
      finish(false);
      if (err instanceof Error) reject(err);
    }
  });
}

async function speakInBrowser(text: string, lang: string): Promise<void> {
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

/** Speak text aloud; resolves when finished or stopped. */
export async function speak(text: string, locale: Locale): Promise<void> {
  const lang = bcp47(locale);
  const native = await nativeTts();
  if (native) {
    try {
      await speakWithPlugin(native, text, lang);
      return;
    } catch {
      /* Older app builds can miss the Capacitor plugin; keep going. */
    }
  }
  const bridge = deviceTts();
  if (bridge) {
    try {
      for (let attempt = 0; attempt < 12 && !bridge.available(); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      if (bridge.available()) {
        await speakWithDevice(bridge, text, lang);
        return;
      }
    } catch {
      /* device engine not ready yet */
    }
  }
  await speakInBrowser(text, lang);
}

export async function stopSpeaking(): Promise<void> {
  const native = await nativeTts();
  if (native) await native.stop().catch(() => undefined);
  try {
    deviceTts()?.stop();
  } catch {
    /* bridge missing on older app builds */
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

  if (isNativeShell() && (await nativePluginReady("SpeechRecognition"))) {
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
