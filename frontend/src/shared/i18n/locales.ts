import type { Locale } from "@/shared/types/models";

export const LOCALE_OPTIONS: { code: Locale; short: string; label: string; english: string }[] = [
  { code: "en", short: "EN", label: "English", english: "English" },
  { code: "te", short: "తె", label: "తెలుగు", english: "Telugu" },
  { code: "hi", short: "हि", label: "हिन्दी", english: "Hindi" },
  { code: "ta", short: "த", label: "தமிழ்", english: "Tamil" },
  { code: "kn", short: "ಕ", label: "ಕನ್ನಡ", english: "Kannada" },
  { code: "mr", short: "म", label: "मराठी", english: "Marathi" },
  { code: "bn", short: "বা", label: "বাংলা", english: "Bengali" },
];

const CODES = new Set<string>(LOCALE_OPTIONS.map((o) => o.code));

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && CODES.has(value);
}

export function localeLabel(code: string): string {
  return LOCALE_OPTIONS.find((o) => o.code === code)?.label || code;
}
