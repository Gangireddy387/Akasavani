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
import { api, bindApiAuth } from "@/shared/services/api-client";
import type { Locale, User } from "@/shared/types/models";
import { getDeviceLocation } from "@/shared/utils/geolocation";
import { useAppearance } from "@/shared/providers/AppearanceProvider";

const TOKEN_KEY = "akasavani_token";
const REFRESH_KEY = "akasavani_refresh";
const LOCALE_KEY = "akasavani_locale";
/** Non-secret flag so Next middleware can gate `/app/*` before paint. */
const SESSION_COOKIE = "akasavani_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30;

function writeSessionCookie() {
  document.cookie = `${SESSION_COOKIE}=1; Path=/; Max-Age=${SESSION_MAX_AGE_SEC}; SameSite=Lax`;
}

function clearSessionCookie() {
  document.cookie = `${SESSION_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  document.cookie = `akasavani_token=; Path=/; Max-Age=0; SameSite=Lax`;
}

function clearLegacyTokenStorage() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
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
  login: (
    email: string,
    password: string,
  ) => Promise<{ mfaRequired: true; challengeId: string; message?: string } | void>;
  completeAdminMfa: (challengeId: string, code: string) => Promise<void>;
  loginWithOtp: (email: string, code: string) => Promise<void>;
  requestLoginOtp: (email: string) => Promise<{ message?: string; delivered: boolean }>;
  loginWithPhoneOtp: (phone: string, code: string) => Promise<void>;
  requestPhoneOtp: (phone: string) => Promise<{ message?: string; delivered: boolean }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  requestRegisterOtp: (email: string) => Promise<{ message?: string; delivered: boolean }>;
  /** Resolves to the new access token */
  register: (payload: Record<string, string>) => Promise<string>;
  updateProfile: (payload: ProfileUpdatePayload) => Promise<User>;
  completeOnboarding: () => Promise<void>;
  loadSampleData: () => Promise<void>;
  clearSampleData: () => Promise<void>;
  logout: () => void;
  deleteAccount: (password: string) => Promise<void>;
  setLocale: (locale: Locale) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

function hasSessionFlag() {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((part) => part.trim().startsWith(`${SESSION_COOKIE}=`));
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
    void import("@/shared/realtime/iceConfig").then((m) => {
      m.bindIceAuth(token);
      if (token) void m.ensureIceConfiguration(token);
    });
  }, [token]);

  useEffect(() => {
    bindApiAuth({
      getAccessToken: () => token,
      getRefreshToken: () => refreshToken,
      onTokensRefreshed: (access, refresh) => {
        writeSessionCookie();
        setToken(access);
        setRefreshToken(refresh || null);
      },
      onSessionExpired: () => {
        clearLegacyTokenStorage();
        clearSessionCookie();
        setToken(null);
        setRefreshToken(null);
        setUser(null);
        syncAccount(null);
      },
      onAccountRemoved: () => {
        clearLegacyTokenStorage();
        clearSessionCookie();
        setToken(null);
        setRefreshToken(null);
        setUser(null);
        syncAccount(null);
        if (
          typeof window !== "undefined" &&
          (window.location.pathname !== "/" ||
            new URLSearchParams(window.location.search).get("removed") !== "1")
        ) {
          window.location.assign("/?removed=1");
        }
      },
    });
    return () => bindApiAuth(null);
  }, [token, refreshToken, syncAccount]);

  useEffect(() => {
    const savedLocale = localStorage.getItem(LOCALE_KEY) as Locale | null;
    if (savedLocale) setLocaleState(savedLocale);

    clearLegacyTokenStorage();
    if (!hasSessionFlag()) {
      clearSessionCookie();
      setLoading(false);
      return;
    }

    api
      .refresh()
      .then(async ({ token: nextToken, refreshToken: nextRefresh }) => {
        writeSessionCookie();
        setToken(nextToken);
        setRefreshToken(nextRefresh || null);
        const { user } = await api.me(nextToken);
        applyUserSession(user);
        const next = (user.language as Locale) || savedLocale || "en";
        setLocaleState(next);
        localStorage.setItem(LOCALE_KEY, next);
      })
      .catch(() => {
        clearSessionCookie();
        syncAccount(null);
      })
      .finally(() => setLoading(false));
  }, [applyUserSession, syncAccount]);

  const applyAuthPayload = useCallback(
    (token: string, nextRefresh: string, user: User) => {
      writeSessionCookie();
      setToken(token);
      setRefreshToken(nextRefresh);
      applyUserSession(user);
      const next = (user.language as Locale) || "en";
      setLocaleState(next);
      localStorage.setItem(LOCALE_KEY, next);
    },
    [applyUserSession],
  );

  const login = useCallback(async (email: string, password: string) => {
    const location = await getDeviceLocation();
    const result = await api.login(email, password, location);
    if (result.mfaRequired && result.challengeId) {
      return {
        mfaRequired: true as const,
        challengeId: result.challengeId,
        message: result.message,
      };
    }
    if (!result.token || !result.refreshToken || !result.user) {
      throw new Error("Login failed");
    }
    applyAuthPayload(result.token, result.refreshToken, result.user);
  }, [applyAuthPayload]);

  const completeAdminMfa = useCallback(
    async (challengeId: string, code: string) => {
      const location = await getDeviceLocation();
      const { token, refreshToken: nextRefresh, user } = await api.verifyAdminMfa(
        challengeId,
        code,
        location,
      );
      applyAuthPayload(token, nextRefresh, user);
    },
    [applyAuthPayload],
  );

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
    writeSessionCookie();
    setToken(token);
    setRefreshToken(nextRefresh);
    applyUserSession(user);
    const next = (user.language as Locale) || "en";
    setLocaleState(next);
    localStorage.setItem(LOCALE_KEY, next);
  }, [applyUserSession]);

  const requestPhoneOtp = useCallback(async (phone: string) => {
    const result = await api.requestPhoneOtp(phone);
    return { message: result.message, delivered: result.delivered };
  }, []);

  const loginWithPhoneOtp = useCallback(async (phone: string, code: string) => {
    const location = await getDeviceLocation();
    const { token, refreshToken: nextRefresh, user } = await api.verifyPhoneOtp(
      phone,
      code,
      location,
    );
    writeSessionCookie();
    setToken(token);
    setRefreshToken(nextRefresh);
    applyUserSession(user);
    const next = (user.language as Locale) || "en";
    setLocaleState(next);
    localStorage.setItem(LOCALE_KEY, next);
  }, [applyUserSession]);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!token) throw new Error("Not signed in");
      const result = await api.changePassword(token, currentPassword, newPassword);
      writeSessionCookie();
      setToken(result.token);
      setRefreshToken(result.refreshToken);
    },
    [token],
  );

  const requestRegisterOtp = useCallback(async (email: string) => {
    const result = await api.requestRegisterOtp(email);
    return { message: result.message, delivered: result.delivered };
  }, []);

  const register = useCallback(async (payload: Record<string, string>) => {
    const location = await getDeviceLocation();
    const { token, refreshToken: nextRefresh, user } = await api.register(
      payload,
      location,
    );
    writeSessionCookie();
    setToken(token);
    setRefreshToken(nextRefresh);
    applyUserSession(user);
    const next = (user.language as Locale) || "en";
    setLocaleState(next);
    localStorage.setItem(LOCALE_KEY, next);
    return token;
  }, [applyUserSession]);

  const logout = useCallback(() => {
    const access = token;
    const refresh = refreshToken;
    if (access) {
      void api.logout(access, refresh).catch(() => undefined);
    }
    clearLegacyTokenStorage();
    clearSessionCookie();
    setToken(null);
    setRefreshToken(null);
    setUser(null);
    syncAccount(null);
  }, [syncAccount, token, refreshToken]);

  const deleteAccount = useCallback(
    async (password: string) => {
      if (!token) throw new Error("Not signed in");
      await api.deleteAccount(token, password);
      clearLegacyTokenStorage();
      clearSessionCookie();
      setToken(null);
      setRefreshToken(null);
      setUser(null);
      syncAccount(null);
    },
    [syncAccount, token],
  );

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
      completeAdminMfa,
      loginWithOtp,
      requestLoginOtp,
      loginWithPhoneOtp,
      requestPhoneOtp,
      changePassword,
      requestRegisterOtp,
      register,
      updateProfile,
      completeOnboarding,
      loadSampleData,
      clearSampleData,
      logout,
      deleteAccount,
      setLocale,
      refresh,
    }),
    [
      user,
      token,
      locale,
      loading,
      login,
      completeAdminMfa,
      loginWithOtp,
      requestLoginOtp,
      loginWithPhoneOtp,
      requestPhoneOtp,
      changePassword,
      requestRegisterOtp,
      register,
      updateProfile,
      completeOnboarding,
      loadSampleData,
      clearSampleData,
      logout,
      deleteAccount,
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
