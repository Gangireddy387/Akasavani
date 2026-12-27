"use client";

import "@/styles/04-auth-landing.css";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { safeNextPath } from "@/shared/utils/safeNextPath";
import { AuthStage } from "@/shared/components/AuthStage";
import { BrandSplash } from "@/shared/components/BrandSplash";
import { BrandWordmark, BRAND_CYCLE_MS } from "@/shared/components/BrandWordmark";
import { LanguageSwitch } from "@/shared/components/LanguageSwitch";
import { Banner, Button, TextField } from "@/shared/components/ui";

const LOGIN_BRAND_MIN_MS = BRAND_CYCLE_MS + 400;

type Mode = "password" | "otp" | "phone";

export default function LoginPage() {
  const {
    login,
    completeAdminMfa,
    loginWithOtp,
    requestLoginOtp,
    loginWithPhoneOtp,
    requestPhoneOtp,
    locale,
    setLocale,
  } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState("");
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSplash, setShowSplash] = useState(false);

  async function finishLogin(runner: () => Promise<void | "pending">) {
    setBusy(true);
    setError("");
    setShowSplash(true);
    const started = Date.now();
    try {
      if ((await runner()) === "pending") {
        setBusy(false);
        setShowSplash(false);
        return;
      }
      const wait = Math.max(0, LOGIN_BRAND_MIN_MS - (Date.now() - started));
      await new Promise((r) => setTimeout(r, wait));
      router.push(nextPath);
    } catch (err) {
      if (err instanceof Error && (err as Error & { code?: string }).code === "ACCOUNT_REMOVED") {
        router.replace("/?removed=1");
        return;
      }
      setError(err instanceof Error ? err.message : t(locale, "loginFailed"));
      setBusy(false);
      setShowSplash(false);
    }
  }

  async function onPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    if (mfaChallenge) {
      await finishLogin(() => completeAdminMfa(mfaChallenge, otp.trim()));
      return;
    }
    await finishLogin(async () => {
      const result = await login(email.trim(), password);
      if (!result?.mfaRequired) return;
      setMfaChallenge(result.challengeId);
      setOtp("");
      setInfo(result.message || t(locale, "adminCodeHint"));
      return "pending";
    });
  }

  function leaveAdminCode() {
    setMfaChallenge("");
    setOtp("");
    setInfo("");
    setError("");
  }

  async function onSendOtp() {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const result = await requestLoginOtp(email.trim());
      setOtpSent(true);
      setInfo(result.message || t(locale, "checkEmailForCode"));
    } catch (err) {
      if (err instanceof Error && (err as Error & { code?: string }).code === "ACCOUNT_REMOVED") {
        router.replace("/?removed=1");
        return;
      }
      setError(err instanceof Error ? err.message : t(locale, "couldNotSendCode"));
    } finally {
      setBusy(false);
    }
  }

  async function onOtpSubmit(e: FormEvent) {
    e.preventDefault();
    await finishLogin(() => loginWithOtp(email.trim(), otp.trim()));
  }

  async function onSendPhoneOtp() {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const result = await requestPhoneOtp(phone.trim());
      setPhoneOtpSent(true);
      setInfo(result.message || t(locale, "checkPhoneForCode"));
    } catch (err) {
      if (err instanceof Error && (err as Error & { code?: string }).code === "ACCOUNT_REMOVED") {
        router.replace("/?removed=1");
        return;
      }
      setError(err instanceof Error ? err.message : t(locale, "couldNotSendCode"));
    } finally {
      setBusy(false);
    }
  }

  async function onPhoneSubmit(e: FormEvent) {
    e.preventDefault();
    await finishLogin(() => loginWithPhoneOtp(phone.trim(), otp.trim()));
  }

  if (showSplash) {
    return <BrandSplash locale={locale} caption={t(locale, "signingYouIn")} />;
  }

  return (
    <AuthStage>
      <div className="auth-shell">
        <form
          onSubmit={
            mode === "password" ? onPasswordSubmit : mode === "phone" ? onPhoneSubmit : onOtpSubmit
          }
          className="glass auth-card auth-card--lifted"
        >
          <Link href="/" className="auth-brand">
            <BrandWordmark locale={locale} />
          </Link>
          <LanguageSwitch locale={locale} onChange={setLocale} />
          <h1 className="auth-title">{t(locale, "login")}</h1>
          <p className="auth-sub">{t(locale, "loginSubtitle")}</p>
          {searchParams.get("reset") === "1" && (
            <Banner tone="success" size="sm" className="mt-3" title={t(locale, "passwordUpdated")}>
              {t(locale, "signInNewPassword")}
            </Banner>
          )}

          {!mfaChallenge && (
            <div className="auth-mode-row mt-3 flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={mode === "password" ? "primary" : "ghost"}
                onClick={() => {
                  setMode("password");
                  setError("");
                  setInfo("");
                }}
              >
                {t(locale, "password")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "otp" ? "primary" : "ghost"}
                onClick={() => {
                  setMode("otp");
                  setError("");
                  setInfo("");
                  setOtp("");
                }}
              >
                {t(locale, "emailCode")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "phone" ? "primary" : "ghost"}
                onClick={() => {
                  setMode("phone");
                  setError("");
                  setInfo("");
                  setOtp("");
                }}
              >
                {t(locale, "phoneCode")}
              </Button>
            </div>
          )}

          <Banner tone="info" size="sm" className="mt-3" title={t(locale, "locationOnLogin")}>
            {t(locale, "locationOnLoginHint")}
          </Banner>

          <div className="mt-3 grid gap-2.5">
            {mode === "phone" ? (
              <TextField
                size="sm"
                label={t(locale, "phone")}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                autoComplete="tel"
                inputMode="tel"
                placeholder={t(locale, "digitMobile")}
              />
            ) : (
              <TextField
                size="sm"
                label={t(locale, "email")}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                readOnly={Boolean(mfaChallenge)}
                autoComplete="email"
                inputMode="email"
              />
            )}

            {mode === "password" && mfaChallenge ? (
              <TextField
                size="sm"
                label={t(locale, "sixDigitCode")}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                required
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="••••••"
              />
            ) : mode === "password" ? (
              <>
                <TextField
                  size="sm"
                  label={t(locale, "password")}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  revealLabel={t(locale, "showPassword")}
                  hideLabel={t(locale, "hidePassword")}
                />
                <p className="text-xs text-[var(--text-muted)]">
                  <Link href="/forgot-password" className="font-semibold text-link">
                    {t(locale, "forgotPassword")}
                  </Link>
                </p>
              </>
            ) : mode === "otp" ? (
              <>
                {otpSent && (
                  <TextField
                    size="sm"
                    label={t(locale, "sixDigitCode")}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="••••••"
                  />
                )}
              </>
            ) : (
              <>
                {phoneOtpSent && (
                  <TextField
                    size="sm"
                    label={t(locale, "sixDigitCode")}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="••••••"
                  />
                )}
              </>
            )}
          </div>

          {info && (
            <Banner
              tone="success"
              size="sm"
              className="mt-3"
              title={
                mfaChallenge
                  ? t(locale, "adminCodeTitle")
                  : mode === "phone"
                    ? t(locale, "codeSent")
                    : t(locale, "emailSent")
              }
            >
              {info}
            </Banner>
          )}

          {error && (
            <Banner tone="danger" size="sm" className="mt-3" title={t(locale, "loginFailed")}>
              {error}
            </Banner>
          )}

          {mode === "password" && mfaChallenge ? (
            <div className="mt-4 grid gap-2">
              <Button type="submit" className="w-full" disabled={busy || otp.length < 6}>
                {t(locale, "verifyAndSignIn")}
              </Button>
              <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={leaveAdminCode}>
                {t(locale, "backToPassword")}
              </Button>
            </div>
          ) : mode === "password" ? (
            <Button type="submit" className="mt-4 w-full" disabled={busy}>
              {t(locale, "login")}
            </Button>
          ) : mode === "otp" ? (
            <div className="mt-4 grid gap-2">
              {!otpSent ? (
                <Button type="button" className="w-full" disabled={busy} onClick={() => void onSendOtp()}>
                  {busy ? t(locale, "loading") : t(locale, "sendLoginCode")}
                </Button>
              ) : (
                <>
                  <Button type="submit" className="w-full" disabled={busy || otp.length < 6}>
                    {t(locale, "login")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void onSendOtp()}
                  >
                    {t(locale, "resendCode")}
                  </Button>
                </>
              )}
            </div>
          ) : (
            <div className="mt-4 grid gap-2">
              {!phoneOtpSent ? (
                <Button
                  type="button"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void onSendPhoneOtp()}
                >
                  {busy ? t(locale, "sending") : t(locale, "sendPhoneCode")}
                </Button>
              ) : (
                <>
                  <Button type="submit" className="w-full" disabled={busy || otp.length < 6}>
                    {t(locale, "login")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void onSendPhoneOtp()}
                  >
                    {t(locale, "resendCode")}
                  </Button>
                </>
              )}
            </div>
          )}

          <p className="mt-3 text-center text-xs text-[var(--text-muted)]">
            {t(locale, "newHere")}{" "}
            <Link
              href={nextPath === "/app" ? "/register" : `/register?next=${encodeURIComponent(nextPath)}`}
              className="font-semibold text-link"
            >
              {t(locale, "register")}
            </Link>
          </p>
          <p className="mt-2 text-center text-xs text-[var(--text-muted)]">
            <Link href="/privacy">{t(locale, "privacy")}</Link>
            {" · "}
            <Link href="/terms">{t(locale, "terms")}</Link>
            {" · "}
            <Link href="/community-guidelines">{t(locale, "communityGuidelines")}</Link>
            {" · "}
            <Link href="/delete-account">{t(locale, "deleteAccount")}</Link>
          </p>
        </form>
      </div>
    </AuthStage>
  );
}
