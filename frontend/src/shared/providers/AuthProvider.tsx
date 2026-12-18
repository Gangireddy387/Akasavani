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
import { api } from "@/shared/services/api-client";
import type { Locale, User } from "@/shared/types/models";
import { getDeviceLocation } from "@/shared/utils/geolocation";
import { useAppearance } from "@/shared/providers/AppearanceProvider";

const TOKEN_KEY = "akasavani_token";
const LOCALE_KEY = "akasavani_locale";

export type ProfileUpdatePayload = {
  name: string;
  bio?: string;
  avatar?: string;
  phone?: string;
  upiVpa?: string;
  upiName?: string;
  state: string;
  district: string;
  mandal?: string;
  village?: string;
  language?: Locale;
  chatTheme?: string;
  appearance?: string;
  colorScheme?: "light" | "dark";
  chatPeopleScope?: "village" | "mandal" | "district";
  chatMessagePrivacy?: "everyone" | "contacts" | "nobody";
  chatReadReceipts?: boolean;
  chatShowAbout?: boolean;
  chatShowPhoto?: boolean;
  chatRingtone?: string;
  location?: { lat?: number; lng?: number; label?: string } | null;
};

interface AuthState {
  user: User | null;
  token: string | null;
  locale: Locale;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginWithOtp: (email: string, code: string) => Promise<void>;
  requestLoginOtp: (email: string) => Promise<{ message?: string; delivered: boolean }>;
  register: (payload: Record<string, string>) => Promise<void>;
  updateProfile: (payload: ProfileUpdatePayload) => Promise<User>;
  completeOnboarding: () => Promise<void>;
  loadSampleData: () => Promise<void>;
  clearSampleData: () => Promise<void>;
  logout: () => void;
  setLocale: (locale: Locale) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/**
 * Per-tab session (sessionStorage) so Tab A can stay Reporter while Tab B logs in as Citizen.
 * New tabs inherit the latest login from localStorage so opening another tab stays signed in.
 */
function readTabToken(): string | null {
  if (typeof window === "undefined") return null;
  const tabToken = sessionStorage.getItem(TOKEN_KEY);
  if (tabToken) return tabToken;
  const shared = localStorage.getItem(TOKEN_KEY);
  if (shared) {
    sessionStorage.setItem(TOKEN_KEY, shared);
    return shared;
  }
  return null;
}

function writeTabToken(token: string) {
  sessionStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(TOKEN_KEY, token);
}

function clearTabToken() {
  const tabToken = sessionStorage.getItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  // Only clear shared seed if it matches this tab (don't log out other tabs' seed unnecessarily)
  if (localStorage.getItem(TOKEN_KEY) === tabToken) {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { syncAccount } = useAppearance();
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [locale, setLocaleState] = useState<Locale>("en");
  const [loading, setLoading] = useState(true);

  const applyUserSession = useCallback(
    (nextUser: User) => {
      setUser(nextUser);
      syncAccount({
        id: nextUser.id,
        appearance: nextUser.appearance,
        colorScheme: nextUser.colorScheme,
        chatTheme: nextUser.chatTheme,
      });
    },
    [syncAccount],
  );

  useEffect(() => {
    document.documentElement.lang = locale === "te" ? "te" : locale === "hi" ? "hi" : "en";
  }, [locale]);

  useEffect(() => {
    const savedLocale = localStorage.getItem(LOCALE_KEY) as Locale | null;
    if (savedLocale) setLocaleState(savedLocale);

    const savedToken = readTabToken();
    if (!savedToken) {
      setLoading(false);
      return;
    }
    api
      .me(savedToken)
      .then(({ user }) => {
        setToken(savedToken);
        applyUserSession(user);
        // Profile language is source of truth; fall back to last local choice
        const next = (user.language as Locale) || savedLocale || "en";
        setLocaleState(next);
        localStorage.setItem(LOCALE_KEY, next);
      })
      .catch(() => {
        sessionStorage.removeItem(TOKEN_KEY);
        if (localStorage.getItem(TOKEN_KEY) === savedToken) {
          localStorage.removeItem(TOKEN_KEY);
        }
        syncAccount(null);
      })
      .finally(() => setLoading(false));
  }, [applyUserSession, syncAccount]);

  const login = useCallback(async (email: string, password: string) => {
    const location = await getDeviceLocation();
    const { token, user } = await api.login(email, password, location);
    writeTabToken(token);
    setToken(token);
    applyUserSession(user);
    const next = (user.language as Locale) || "en";
    setLocaleState(next);
    localStorage.setItem(LOCALE_KEY, next);
  }, [applyUserSession]);

  const requestLoginOtp = useCallback(async (email: string) => {
    const result = await api.requestLoginOtp(email);
    return { message: result.message, delivered: result.delivered };
  }, []);

  const loginWithOtp = useCallback(async (email: string, code: string) => {
    const location = await getDeviceLocation();
    const { token, user } = await api.verifyLoginOtp(email, code, location);
    writeTabToken(token);
    setToken(token);
    applyUserSession(user);
    const next = (user.language as Locale) || "en";
    setLocaleState(next);
    localStorage.setItem(LOCALE_KEY, next);
  }, [applyUserSession]);

  const register = useCallback(async (payload: Record<string, string>) => {
    const location = await getDeviceLocation();
    const { token, user } = await api.register(payload, location);
    writeTabToken(token);
    setToken(token);
    applyUserSession(user);
    const next = (user.language as Locale) || "en";
    setLocaleState(next);
    localStorage.setItem(LOCALE_KEY, next);
  }, [applyUserSession]);

  const logout = useCallback(() => {
    clearTabToken();
    setToken(null);
    setUser(null);
    syncAccount(null);
  }, [syncAccount]);

  const updateProfile = useCallback(
    async (payload: ProfileUpdatePayload) => {
      if (!token) throw new Error("Not signed in");
      const { user } = await api.updateProfile(token, payload);
      applyUserSession(user);
      const nextLocale = (user.language as Locale) || payload.language || "en";
      setLocaleState(nextLocale);
      localStorage.setItem(LOCALE_KEY, nextLocale);
      return user;
    },
    [token, applyUserSession],
  );

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    localStorage.setItem(LOCALE_KEY, next);
  }, []);

  const refresh = useCallback(async () => {
    if (!token) return;
    const { user } = await api.me(token);
    applyUserSession(user);
  }, [token, applyUserSession]);

  const completeOnboarding = useCallback(async () => {
    if (!token) return;
    const { user } = await api.completeOnboarding(token);
    applyUserSession(user);
  }, [token, applyUserSession]);

  const loadSampleData = useCallback(async () => {
    if (!token) return;
    const { user } = await api.loadSampleData(token);
    applyUserSession(user);
    window.dispatchEvent(new Event("akasavani-feed-scope"));
  }, [token, applyUserSession]);

  const clearSampleData = useCallback(async () => {
    if (!token) return;
    const { user } = await api.clearSampleData(token);
    applyUserSession(user);
    window.dispatchEvent(new Event("akasavani-feed-scope"));
  }, [token, applyUserSession]);

  const value = useMemo(
    () => ({
      user,
      token,
      locale,
      loading,
      login,
      loginWithOtp,
      requestLoginOtp,
      register,
      updateProfile,
      completeOnboarding,
      loadSampleData,
      clearSampleData,
      logout,
      setLocale,
      refresh,
    }),
    [
      user,
      token,
      locale,
      loading,
      login,
      loginWithOtp,
      requestLoginOtp,
      register,
      updateProfile,
      completeOnboarding,
      loadSampleData,
      clearSampleData,
      logout,
      setLocale,
      refresh,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
