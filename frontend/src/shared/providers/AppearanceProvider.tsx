"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  APPEARANCE_ACCOUNT_KEY,
  APPEARANCE_KEY,
  APPEARANCES,
  DEFAULT_APPEARANCE,
  DEFAULT_SCHEME,
  SCHEME_KEY,
  accountAppearanceKey,
  accountSchemeKey,
  appearanceToChatTheme,
  chatThemeToAppearance,
  isAppearanceId,
  isColorScheme,
  type AppearanceId,
  type AppearanceTheme,
  type ColorScheme,
} from "@/shared/appearance/themes";

const CHAT_THEME_KEY = "akasavani_chat_theme";

type AccountLooks = {
  id: string;
  appearance?: string | null;
  colorScheme?: string | null;
  chatTheme?: string | null;
};

type AppearanceState = {
  appearance: AppearanceId;
  scheme: ColorScheme;
  theme: AppearanceTheme;
  themes: AppearanceTheme[];
  setAppearance: (id: AppearanceId) => void;
  setScheme: (scheme: ColorScheme) => void;
  toggleScheme: () => void;
  /** Apply the signed-in account's saved look (or guest defaults on logout). */
  syncAccount: (account: AccountLooks | null) => void;
};

const AppearanceContext = createContext<AppearanceState | null>(null);

function applyDom(appearance: AppearanceId, scheme: ColorScheme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.appearance = appearance;
  document.documentElement.dataset.scheme = scheme;
}

function readGuestAppearance(): AppearanceId {
  const saved = localStorage.getItem(APPEARANCE_KEY);
  return isAppearanceId(saved) ? saved : DEFAULT_APPEARANCE;
}

function readGuestScheme(): ColorScheme {
  const saved = localStorage.getItem(SCHEME_KEY);
  return isColorScheme(saved) ? saved : DEFAULT_SCHEME;
}

/** Prefer last account cache so refresh keeps that user's look before /me returns. */
function readBootAppearance(): AppearanceId {
  const accountId = localStorage.getItem(APPEARANCE_ACCOUNT_KEY);
  if (accountId) {
    const cached = localStorage.getItem(accountAppearanceKey(accountId));
    if (isAppearanceId(cached)) return cached;
  }
  return readGuestAppearance();
}

function readBootScheme(): ColorScheme {
  const accountId = localStorage.getItem(APPEARANCE_ACCOUNT_KEY);
  if (accountId) {
    const cached = localStorage.getItem(accountSchemeKey(accountId));
    if (isColorScheme(cached)) return cached;
  }
  return readGuestScheme();
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<AppearanceId>(DEFAULT_APPEARANCE);
  const [scheme, setSchemeState] = useState<ColorScheme>(DEFAULT_SCHEME);
  const accountIdRef = useRef<string | null>(null);
  const schemeRef = useRef(scheme);
  const appearanceRef = useRef(appearance);
  schemeRef.current = scheme;
  appearanceRef.current = appearance;

  useEffect(() => {
    const accountId = localStorage.getItem(APPEARANCE_ACCOUNT_KEY);
    if (accountId) accountIdRef.current = accountId;
    const nextAppearance = readBootAppearance();
    const nextScheme = readBootScheme();
    setAppearanceState(nextAppearance);
    setSchemeState(nextScheme);
    applyDom(nextAppearance, nextScheme);
  }, []);

  const persistLocal = useCallback(
    (id: AppearanceId, nextScheme: ColorScheme, userId: string | null) => {
      if (userId) {
        localStorage.setItem(APPEARANCE_ACCOUNT_KEY, userId);
        localStorage.setItem(accountAppearanceKey(userId), id);
        localStorage.setItem(accountSchemeKey(userId), nextScheme);
      } else {
        localStorage.removeItem(APPEARANCE_ACCOUNT_KEY);
        localStorage.setItem(APPEARANCE_KEY, id);
        localStorage.setItem(SCHEME_KEY, nextScheme);
      }
      localStorage.setItem(CHAT_THEME_KEY, appearanceToChatTheme(id));
    },
    [],
  );

  const setAppearance = useCallback(
    (id: AppearanceId) => {
      setAppearanceState(id);
      const nextScheme = schemeRef.current;
      persistLocal(id, nextScheme, accountIdRef.current);
      applyDom(id, nextScheme);
      window.dispatchEvent(
        new CustomEvent("akasavani-chat-theme", {
          detail: { chatTheme: appearanceToChatTheme(id) },
        }),
      );
    },
    [persistLocal],
  );

  const setScheme = useCallback(
    (next: ColorScheme) => {
      setSchemeState(next);
      persistLocal(appearanceRef.current, next, accountIdRef.current);
      applyDom(appearanceRef.current, next);
    },
    [persistLocal],
  );

  const toggleScheme = useCallback(() => {
    setScheme(schemeRef.current === "dark" ? "light" : "dark");
  }, [setScheme]);

  const syncAccount = useCallback(
    (account: AccountLooks | null) => {
      if (!account) {
        accountIdRef.current = null;
        localStorage.removeItem(APPEARANCE_ACCOUNT_KEY);
        const nextAppearance = readGuestAppearance();
        const nextScheme = readGuestScheme();
        setAppearanceState(nextAppearance);
        setSchemeState(nextScheme);
        applyDom(nextAppearance, nextScheme);
        return;
      }

      accountIdRef.current = account.id;
      const cached = localStorage.getItem(accountAppearanceKey(account.id));
      const cachedScheme = localStorage.getItem(accountSchemeKey(account.id));

      const nextAppearance = isAppearanceId(account.appearance)
        ? account.appearance
        : isAppearanceId(cached)
          ? cached
          : chatThemeToAppearance(account.chatTheme);

      const nextScheme = isColorScheme(account.colorScheme)
        ? account.colorScheme
        : nextAppearance === "night"
          ? "dark"
          : isColorScheme(cachedScheme)
            ? cachedScheme
            : DEFAULT_SCHEME;

      setAppearanceState(nextAppearance);
      setSchemeState(nextScheme);
      persistLocal(nextAppearance, nextScheme, account.id);
      applyDom(nextAppearance, nextScheme);
      window.dispatchEvent(
        new CustomEvent("akasavani-chat-theme", {
          detail: { chatTheme: appearanceToChatTheme(nextAppearance) },
        }),
      );
    },
    [persistLocal],
  );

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
      syncAccount,
    }),
    [appearance, scheme, theme, setAppearance, setScheme, toggleScheme, syncAccount],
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
