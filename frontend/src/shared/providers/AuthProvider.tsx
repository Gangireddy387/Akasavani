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
  api,
  bindApiAuth,
  REFRESH_TOKEN_STORAGE_KEY,
} from "@/shared/services/api-client";
import type { Locale, User } from "@/shared/types/models";
import { getDeviceLocation } from "@/shared/utils/geolocation";
import { useAppearance } from "@/shared/providers/AppearanceProvider";

const TOKEN_KEY = "akasavani_token";
const LOCALE_KEY = "akasavani_locale";
/** Readable cookie so Next middleware can gate `/app/*` before paint. */
const TOKEN_COOKIE = "akasavani_token";
const TOKEN_MAX_AGE_SEC = 60 * 60 * 24 * 30;

function writeAuthCookie(token: string) {
  document.cookie = `${TOKEN_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${TOKEN_MAX_AGE_SEC}; SameSite=Lax`;
}

function clearAuthCookie() {
  document.cookie = `${TOKEN_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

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

function readTabRefresh(): string | null {
  if (typeof window === "undefined") return null;
  return (
    sessionStorage.getItem(REFRESH_TOKEN_STORAGE_KEY) ||
    localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)
  );
}

function writeTabTokens(access: string, refresh: string) {
  sessionStorage.setItem(TOKEN_KEY, access);
  localStorage.setItem(TOKEN_KEY, access);
  sessionStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refresh);
  localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refresh);
  writeAuthCookie(access);
}

function clearTabToken() {
  const tabToken = sessionStorage.getItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
  if (localStorage.getItem(TOKEN_KEY) === tabToken) {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
  }
  clearAuthCookie();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { syncAccount } = useAppearance();
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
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
    bindApiAuth({
      getAccessToken: () => token ?? readTabToken(),
      getRefreshToken: () => refreshToken ?? readTabRefresh(),
      onTokensRefreshed: (access, refresh) => {
        writeTabTokens(access, refresh);
        setToken(access);
        setRefreshToken(refresh);
      },
      onSessionExpired: () => {
        clearTabToken();
        setToken(null);
        setRefreshToken(null);
        setUser(null);
        syncAccount(null);
      },
    });
    return () => bindApiAuth(null);
  }, [token, refreshToken, syncAccount]);

  useEffect(() => {
    const savedLocale = localStorage.getItem(LOCALE_KEY) as Locale | null;
    if (savedLocale) setLocaleState(savedLocale);

    const savedToken = readTabToken();
    const savedRefresh = readTabRefresh();
    if (!savedToken) {
      clearAuthCookie();
      setLoading(false);
      return;
    }
    writeAuthCookie(savedToken);
    if (savedRefresh) setRefreshToken(savedRefresh);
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
        clearAuthCookie();
        syncAccount(null);
      })
      .finally(() => setLoading(false));
  }, [applyUserSession, syncAccount]);

  const login = useCallback(async (email: string, password: string) => {
    const location = await getDeviceLocation();
    const { token, refreshToken: nextRefresh, user } = await api.login(
      email,
      password,
      location,
    );
    writeTabTokens(token, nextRefresh);
    setToken(token);
    setRefreshToken(nextRefresh);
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
    const { token, refreshToken: nextRefresh, user } = await api.verifyLoginOtp(
      email,
      code,
      location,
    );
    writeTabTokens(token, nextRefresh);
    setToken(token);
    setRefreshToken(nextRefresh);
    applyUserSession(user);
    const next = (user.language as Locale) || "en";
    setLocaleState(next);
    localStorage.setItem(LOCALE_KEY, next);
  }, [applyUserSession]);

  const register = useCallback(async (payload: Record<string, string>) => {
    const location = await getDeviceLocation();
    const { token, refreshToken: nextRefresh, user } = await api.register(
      payload,
      location,
    );
    writeTabTokens(token, nextRefresh);
    setToken(token);
    setRefreshToken(nextRefresh);
    applyUserSession(user);
    const next = (user.language as Locale) || "en";
    setLocaleState(next);
    localStorage.setItem(LOCALE_KEY, next);
  }, [applyUserSession]);

  const logout = useCallback(() => {
    const access = token ?? readTabToken();
    const refresh = refreshToken ?? readTabRefresh();
    if (access) {
      void api.logout(access, refresh).catch(() => undefined);
    }
    clearTabToken();
    setToken(null);
    setRefreshToken(null);
    setUser(null);
    syncAccount(null);
  }, [syncAccount, token, refreshToken]);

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
