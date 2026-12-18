export type AppearanceId =
  | "coastal"
  | "monsoon"
  | "harbor"
  | "leaf"
  | "classic"
  | "ocean"
  | "dusk"
  | "warm"
  | "night";

export type ColorScheme = "light" | "dark";

export type AppearanceTheme = {
  id: AppearanceId;
  name: string;
  tagline: string;
  /** Swatches: primary · secondary · surface */
  swatches: [string, string, string];
  /** Matches Messages chat wallpaper theme when set */
  chatTheme?: string;
};

export const APPEARANCES: AppearanceTheme[] = [
  {
    id: "coastal",
    name: "Coastal",
    tagline: "Primary teal · secondary deep · white surface",
    swatches: ["#127a93", "#0a3540", "#ffffff"],
    chatTheme: "ocean",
  },
  {
    id: "monsoon",
    name: "Monsoon",
    tagline: "Primary green · secondary deep · white surface",
    swatches: ["#1f7a52", "#0d3d2e", "#ffffff"],
    chatTheme: "leaf",
  },
  {
    id: "harbor",
    name: "Harbor",
    tagline: "Primary sea glass · secondary slate · white surface",
    swatches: ["#2a7f8f", "#152238", "#ffffff"],
    chatTheme: "ocean",
  },
  {
    id: "leaf",
    name: "Leaf",
    tagline: "Soft green WhatsApp-style chat + app",
    swatches: ["#1f7a52", "#0d3d2e", "#e8efe9"],
    chatTheme: "leaf",
  },
  {
    id: "classic",
    name: "Classic",
    tagline: "Warm sand wallpaper · green bubbles",
    swatches: ["#25d366", "#075e54", "#ece5dd"],
    chatTheme: "classic",
  },
  {
    id: "ocean",
    name: "Ocean",
    tagline: "Cool blue chat room",
    swatches: ["#0288d1", "#01579b", "#d9eaf5"],
    chatTheme: "ocean",
  },
  {
    id: "dusk",
    name: "Dusk",
    tagline: "Evening purple mist",
    swatches: ["#7e57c2", "#4527a0", "#e8e0f0"],
    chatTheme: "dusk",
  },
  {
    id: "warm",
    name: "Sunset",
    tagline: "Warm peach bubbles",
    swatches: ["#ef6c00", "#bf360c", "#f6e7d8"],
    chatTheme: "warm",
  },
  {
    id: "night",
    name: "Night",
    tagline: "Dark chat room · deep teal send",
    swatches: ["#00a884", "#111b21", "#0b141a"],
    chatTheme: "night",
  },
];

export const DEFAULT_APPEARANCE: AppearanceId = "coastal";
export const DEFAULT_SCHEME: ColorScheme = "light";
export const APPEARANCE_KEY = "akasavani_appearance";
export const SCHEME_KEY = "akasavani_scheme";
/** Last signed-in account id — used for FOUC-free boot of that account's look */
export const APPEARANCE_ACCOUNT_KEY = "akasavani_appearance_account";

const APPEARANCE_IDS = new Set(APPEARANCES.map((t) => t.id));

export function isAppearanceId(v: string | null | undefined): v is AppearanceId {
  return !!v && APPEARANCE_IDS.has(v as AppearanceId);
}

export function isColorScheme(v: string | null | undefined): v is ColorScheme {
  return v === "light" || v === "dark";
}

export function appearanceToChatTheme(id: AppearanceId): string {
  return APPEARANCES.find((t) => t.id === id)?.chatTheme || "leaf";
}

/** Best-effort reverse map when older accounts only have chat_theme. */
export function chatThemeToAppearance(chatTheme?: string | null): AppearanceId {
  const id = String(chatTheme || "").toLowerCase();
  if (id === "default") return "leaf";
  const match = APPEARANCES.find((t) => t.chatTheme === id || t.id === id);
  return match?.id || DEFAULT_APPEARANCE;
}

export function accountAppearanceKey(userId: string) {
  return `${APPEARANCE_KEY}:${userId}`;
}

export function accountSchemeKey(userId: string) {
  return `${SCHEME_KEY}:${userId}`;
}
