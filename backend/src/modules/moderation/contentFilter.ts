/**
 * Rule-based screening for user text. Abuse is rejected at submit time so the author can
 * rephrase; spam only raises a score, and callers hold high scorers for a human to review.
 */

/**
 * Romanized terms match whole words only (after normalising), so place names like
 * Chodavaram or words like "Dickens" never trip them. Deliberately absent because they are
 * everyday words here: bc/mc (Backward Classes, Municipal Corporation), chod ("chod do"),
 * dengu (dengue), sule (a surname), sunni, magi (squeezed "Maggi"), chudi (bangles), boli.
 */
const LATIN_ABUSE = [
  // English
  "fuck", "fucking", "fucker", "fucked", "fck", "fuk", "motherfucker", "bitch", "bitches",
  "bastard", "slut", "whore", "cunt", "asshole", "dickhead", "retard",
  // Hindi / Urdu
  "madarchod", "maderchod", "behenchod", "bhenchod", "benchod", "chutiya", "chutiye", "chootiya",
  "bhosdike", "bhosadike", "bhosdi", "randi", "gandu", "harami", "haramzada", "lauda", "lavda",
  "lawda",
  // Telugu
  "lanja", "lanjakoduku", "lanjakodaka", "dengey", "dengutha", "modda", "puku", "pooku",
  // Tamil
  "punda", "pundai", "thevidiya", "thevdiya", "otha", "oombu", "koothi",
  // Kannada
  "soole", "bolimaga", "tunne", "thunne",
  // Marathi
  "zavadya", "bhadwa", "bhadwe", "aighalya",
  // Bengali
  "khanki", "bokachoda",
];

/** Native-script terms match anywhere in a word, because these languages add suffixes. */
const SCRIPT_ABUSE = [
  // Hindi / Marathi (Devanagari)
  "मादरचोद", "बहनचोद", "भेनचोद", "चूतिया", "चुतिया", "भोसडी", "भोसड़ी", "रंडी", "गांडू", "हरामज़ादा",
  "हरामजादा", "लौड़ा", "लौडा", "झवाड्या", "भडवा",
  // Telugu
  "లంజ", "దెంగ", "మొడ్డ", "పూకు",
  // Tamil
  "புண்டை", "தேவடியா", "ஓத்தா", "ஊம்பு",
  // Kannada
  "ಸೂಳೆ", "ಬೋಳಿಮಗ", "ತುಣ್ಣೆ",
  // Bengali
  "খানকি", "বোকাচোদা", "মাগী",
];

const SPAM_PHRASES = [
  "earn money",
  "earn daily",
  "work from home",
  "part time job",
  "click here",
  "click the link",
  "100% guaranteed",
  "guaranteed income",
  "free recharge",
  "lottery",
  "you have won",
  "you won",
  "instant loan",
  "loan approved",
  "double your money",
  "investment plan",
  "crypto",
  "bitcoin",
  "forex",
  "betting",
  "satta",
  "matka",
  "join my channel",
  "telegram channel",
  "dm for",
  "whatsapp me",
  "limited offer",
  "kyc update",
  "bank account blocked",
];

const LEET: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i",
};

const LATIN_SET = new Set(LATIN_ABUSE);
const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|in|xyz|top|club|online|site|link|ly|me)\b/gi;
const PHONE_RE = /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g;

function stripInvisible(text: string) {
  return text.normalize("NFKC").replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, "");
}

/** Lowercase, undo leetspeak, squeeze runs of a letter ("fuuuck" → "fuck"). */
function latinTokens(text: string): string[] {
  const lowered = stripInvisible(text).toLowerCase();
  const deleeted = lowered.replace(/[013457@$!]/g, (c) => LEET[c] || c);
  const tokens = deleeted.split(/[^a-z]+/).filter(Boolean);
  // "f.u.c.k" / "a f u c k": every stretch of a run of single letters is a candidate word
  const joined: string[] = [];
  let run = "";
  const flush = () => {
    const letters = run.slice(0, 30);
    for (let i = 0; i < letters.length; i += 1) {
      for (let j = i + 3; j <= letters.length; j += 1) joined.push(letters.slice(i, j));
    }
    run = "";
  };
  for (const token of tokens) {
    if (token.length === 1) {
      run += token;
      continue;
    }
    flush();
    joined.push(token);
  }
  flush();
  return joined.map((token) => token.replace(/(.)\1+/g, "$1$1")).flatMap((token) => {
    const squeezed = token.replace(/(.)\1+/g, "$1");
    return squeezed === token ? [token] : [token, squeezed];
  });
}

export function findAbuse(text: string): string[] {
  if (!text) return [];
  const hits = new Set<string>();
  for (const token of latinTokens(text)) {
    if (LATIN_SET.has(token)) hits.add(token);
  }
  const plain = stripInvisible(text);
  for (const term of SCRIPT_ABUSE) {
    if (plain.includes(term)) hits.add(term);
  }
  return [...hits];
}

export type SpamSignal =
  | "links"
  | "new_account_link"
  | "spam_phrase"
  | "repeated_chars"
  | "shouting"
  | "many_numbers";

export type SpamAssessment = { score: number; signals: SpamSignal[] };

/** Score ≥ SPAM_HOLD_SCORE means a human should look before the public sees it. */
export const SPAM_HOLD_SCORE = 4;

export function assessSpam(text: string, opts: { accountAgeHours?: number } = {}): SpamAssessment {
  const signals: SpamSignal[] = [];
  let score = 0;
  const plain = stripInvisible(text);
  const lower = plain.toLowerCase();

  const links = plain.match(URL_RE) || [];
  if (links.length >= 3) {
    score += 2;
    signals.push("links");
  }
  if (links.length > 0 && opts.accountAgeHours != null && opts.accountAgeHours < 24) {
    score += 2;
    signals.push("new_account_link");
  }

  const phrases = SPAM_PHRASES.filter((phrase) => lower.includes(phrase)).length;
  if (phrases > 0) {
    score += Math.min(phrases, 2) * 2;
    signals.push("spam_phrase");
  }

  if (/(.)\1{7,}/u.test(plain)) {
    score += 1;
    signals.push("repeated_chars");
  }

  const letters = plain.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 20 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.7) {
    score += 1;
    signals.push("shouting");
  }

  const phones = new Set((plain.match(PHONE_RE) || []).map((p) => p.replace(/\D/g, "").slice(-10)));
  if (phones.size >= 2) {
    score += 1;
    signals.push("many_numbers");
  }

  return { score, signals };
}

export const ABUSE_MESSAGE =
  "Please remove abusive or offensive words. Akasavani is for everyone in your area.";
