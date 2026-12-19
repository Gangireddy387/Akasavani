import type { AppearanceId } from "@/shared/appearance/themes";

export const CHAT_THEMES = [
  {
    id: "leaf",
    label: "Leaf",
    hint: "Soft green WhatsApp-style",
    appearance: "leaf" as AppearanceId,
  },
  {
    id: "classic",
    label: "Classic",
    hint: "Warm sand wallpaper",
    appearance: "classic" as AppearanceId,
  },
  {
    id: "ocean",
    label: "Ocean",
    hint: "Cool blue chat",
    appearance: "ocean" as AppearanceId,
  },
  {
    id: "dusk",
    label: "Dusk",
    hint: "Evening purple mist",
    appearance: "dusk" as AppearanceId,
  },
  {
    id: "warm",
    label: "Sunset",
    hint: "Warm peach bubbles",
    appearance: "warm" as AppearanceId,
  },
  {
    id: "night",
    label: "Night",
    hint: "Dark chat room",
    appearance: "night" as AppearanceId,
  },
] as const;

export type ChatThemeId = (typeof CHAT_THEMES)[number]["id"];

export function normalizeChatTheme(value?: string | null): ChatThemeId {
  const raw = String(value || "leaf");
  const id = raw === "default" ? "leaf" : raw;
  return CHAT_THEMES.some((t) => t.id === id) ? (id as ChatThemeId) : "leaf";
}

/** WhatsApp-style About presets — any role can pick or write custom */
export const ABOUT_PRESET_KEYS = [
  "aboutPresetHey",
  "aboutPresetAvailable",
  "aboutPresetBusy",
  "aboutPresetSchool",
  "aboutPresetMovies",
  "aboutPresetWork",
  "aboutPresetBattery",
  "aboutPresetWhatsApp",
  "aboutPresetMeeting",
  "aboutPresetGym",
  "aboutPresetSleeping",
  "aboutPresetUrgent",
] as const;
