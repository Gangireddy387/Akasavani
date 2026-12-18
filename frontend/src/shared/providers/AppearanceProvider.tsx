"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  APPEARANCE_KEY,
  APPEARANCES,
  DEFAULT_APPEARANCE,
  DEFAULT_SCHEME,
  SCHEME_KEY,
  appearanceToChatTheme,
  isAppearanceId,
  isColorScheme,
  type AppearanceId,
  type AppearanceTheme,
  type ColorScheme,
} from "@/shared/appearance/themes";

const CHAT_THEME_KEY = "akasavani_chat_theme";

type AppearanceState = {
  appearance: AppearanceId;
  scheme: ColorScheme;
  theme: AppearanceTheme;
  themes: AppearanceTheme[];
  setAppearance: (id: AppearanceId) => void;
  setScheme: (scheme: ColorScheme) => void;
  toggleScheme: () => void;
};

const AppearanceContext = createContext<AppearanceState | null>(null);

function applyDom(appearance: AppearanceId, scheme: ColorScheme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.appearance = appearance;
  document.documentElement.dataset.scheme = scheme;
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<AppearanceId>(DEFAULT_APPEARANCE);
  const [scheme, setSchemeState] = useState<ColorScheme>(DEFAULT_SCHEME);

  useEffect(() => {
    const savedAppearance = localStorage.getItem(APPEARANCE_KEY);
    const savedScheme = localStorage.getItem(SCHEME_KEY);
    const nextAppearance = isAppearanceId(savedAppearance)
      ? savedAppearance
      : DEFAULT_APPEARANCE;
    const nextScheme = isColorScheme(savedScheme) ? savedScheme : DEFAULT_SCHEME;
    setAppearanceState(nextAppearance);
    setSchemeState(nextScheme);
    applyDom(nextAppearance, nextScheme);
  }, []);

  const setAppearance = useCallback((id: AppearanceId) => {
    setAppearanceState(id);
    localStorage.setItem(APPEARANCE_KEY, id);
    localStorage.setItem(CHAT_THEME_KEY, appearanceToChatTheme(id));
    applyDom(id, scheme);
    window.dispatchEvent(
      new CustomEvent("akasavani-chat-theme", {
        detail: { chatTheme: appearanceToChatTheme(id) },
      }),
    );
  }, [scheme]);

  const setScheme = useCallback(
    (next: ColorScheme) => {
      setSchemeState(next);
      localStorage.setItem(SCHEME_KEY, next);
      applyDom(appearance, next);
    },
    [appearance],
  );

  const toggleScheme = useCallback(() => {
    setScheme(scheme === "dark" ? "light" : "dark");
  }, [scheme, setScheme]);

  const theme = useMemo(
    () => APPEARANCES.find((t) => t.id === appearance) || APPEARANCES[0],
    [appearance],
  );

  const value = useMemo(
    () => ({
      appearance,
      scheme,
      theme,
      themes: APPEARANCES,
      setAppearance,
      setScheme,
      toggleScheme,
    }),
    [appearance, scheme, theme, setAppearance, setScheme, toggleScheme],
  );

  return (
    <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>
  );
}

export function useAppearance() {
  const ctx = useContext(AppearanceContext);
  if (!ctx) throw new Error("useAppearance must be used within AppearanceProvider");
  return ctx;
}
