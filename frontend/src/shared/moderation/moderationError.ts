import { t, type DictKey } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

const CODE_KEYS: Record<string, DictKey> = {
  abusive: "modAbusive",
  spam: "modSpam",
  too_fast: "modTooFast",
  duplicate: "modDuplicate",
};

/** The server's automatic checks answer with a code; show those in the reader's language. */
export function submitErrorMessage(locale: Locale, err: unknown, fallback: DictKey): string {
  const code = (err as { code?: string } | null)?.code;
  if (code && CODE_KEYS[code]) return t(locale, CODE_KEYS[code]);
  return err instanceof Error && err.message ? err.message : t(locale, fallback);
}

export const SPAM_SIGNAL_KEYS: Record<string, DictKey> = {
  links: "spamSignalLinks",
  new_account_link: "spamSignalNewLink",
  spam_phrase: "spamSignalPhrase",
  repeated_chars: "spamSignalRepeat",
  shouting: "spamSignalShouting",
  many_numbers: "spamSignalNumbers",
};

/** "spam:links,spam_phrase" → localized, comma-joined reasons. */
export function autoFlagReasons(locale: Locale, flag: string): string {
  const signals = flag.replace(/^spam:/, "").split(",").filter(Boolean);
  return signals.map((s) => (SPAM_SIGNAL_KEYS[s] ? t(locale, SPAM_SIGNAL_KEYS[s]) : s)).join(", ");
}
