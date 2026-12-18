"use client";

import "@/styles/04-auth-landing.css";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { AuthStage } from "@/shared/components/AuthStage";
import { BrandSplash } from "@/shared/components/BrandSplash";
import { BrandWordmark, BRAND_CYCLE_MS } from "@/shared/components/BrandWordmark";
import { Banner, Button, TextField } from "@/shared/components/ui";

const LOGIN_BRAND_MIN_MS = BRAND_CYCLE_MS + 400;

type Mode = "password" | "otp";

export default function LoginPage() {
  const { login, loginWithOtp, requestLoginOtp, locale } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSplash, setShowSplash] = useState(false);

  async function finishLogin(runner: () => Promise<void>) {
    setBusy(true);
    setError("");
    setShowSplash(true);
    const started = Date.now();
    try {
      await runner();
      const wait = Math.max(0, LOGIN_BRAND_MIN_MS - (Date.now() - started));
      await new Promise((r) => setTimeout(r, wait));
      router.push("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
      setBusy(false);
      setShowSplash(false);
    }
  }

  async function onPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    await finishLogin(() => login(email.trim(), password));
  }

  async function onSendOtp() {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const result = await requestLoginOtp(email.trim());
      setOtpSent(true);
      setInfo(result.message || "Check your email for a 6-digit code.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send code");
    } finally {
      setBusy(false);
    }
  }

  async function onOtpSubmit(e: FormEvent) {
    e.preventDefault();
    await finishLogin(() => loginWithOtp(email.trim(), otp.trim()));
  }

  if (showSplash) {
    return <BrandSplash locale={locale} caption="Signing you in…" />;
  }

  return (
    <AuthStage>
      <div className="auth-shell">
        <form
          onSubmit={mode === "password" ? onPasswordSubmit : onOtpSubmit}
          className="glass auth-card auth-card--lifted"
        >
          <Link href="/" className="auth-brand">
            <BrandWordmark locale={locale} />
          </Link>
          <h1 className="auth-title">{t(locale, "login")}</h1>
          <p className="auth-sub">Sign in with your email and password, or an email code.</p>

          <div className="mt-3 flex gap-2">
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
              Password
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "otp" ? "primary" : "ghost"}
              onClick={() => {
                setMode("otp");
                setError("");
                setInfo("");
              }}
            >
              Email code
            </Button>
          </div>

          <Banner tone="info" size="sm" className="mt-3" title="Location on login">
            Allow GPS when prompted so we know where you signed in from.
          </Banner>

          <div className="mt-3 grid gap-2.5">
            <TextField
              size="sm"
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              inputMode="email"
            />

            {mode === "password" ? (
              <TextField
                size="sm"
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
            ) : (
              <>
                {otpSent && (
                  <TextField
                    size="sm"
                    label="6-digit code"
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
            <Banner tone="success" size="sm" className="mt-3" title="Email sent">
              {info}
            </Banner>
          )}

          {error && (
            <Banner tone="danger" size="sm" className="mt-3" title="Login failed">
              {error}
            </Banner>
          )}

          {mode === "password" ? (
            <Button type="submit" className="mt-4 w-full" disabled={busy}>
              {t(locale, "login")}
            </Button>
          ) : (
            <div className="mt-4 grid gap-2">
              {!otpSent ? (
                <Button type="button" className="w-full" disabled={busy} onClick={() => void onSendOtp()}>
                  {busy ? "Sending…" : "Send login code"}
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
                    Resend code
                  </Button>
                </>
              )}
            </div>
          )}

          <p className="mt-3 text-center text-xs text-[var(--text-muted)]">
            New here?{" "}
            <Link href="/register" className="font-semibold text-link">
              {t(locale, "register")}
            </Link>
          </p>
        </form>
      </div>
    </AuthStage>
  );
}
