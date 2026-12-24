"use client";

import "@/styles/04-auth-landing.css";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { api } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { AuthStage } from "@/shared/components/AuthStage";
import { BrandWordmark } from "@/shared/components/BrandWordmark";
import { LanguageSwitch } from "@/shared/components/LanguageSwitch";
import { Banner, Button, TextField } from "@/shared/components/ui";

export default function ForgotPasswordPage() {
  const { locale, setLocale } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSend(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const result = await api.requestPasswordReset(email.trim());
      setSent(true);
      setInfo(result.message || t(locale, "resetCodeSent"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotSendReset"));
    } finally {
      setBusy(false);
    }
  }

  async function onReset(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.resetPassword(email.trim(), code.trim(), password);
      router.push("/login?reset=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotResetPassword"));
      setBusy(false);
    }
  }

  return (
    <AuthStage>
      <div className="auth-shell">
        <form
          onSubmit={sent ? onReset : onSend}
          className="glass auth-card auth-card--lifted"
        >
          <Link href="/" className="auth-brand">
            <BrandWordmark locale={locale} />
          </Link>
          <LanguageSwitch locale={locale} onChange={setLocale} />
          <h1 className="auth-title">{t(locale, "resetPassword")}</h1>
          <p className="auth-sub">{t(locale, "resetPasswordHint")}</p>

          <div className="mt-3 grid gap-2.5">
            <TextField
              size="sm"
              label={t(locale, "email")}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              inputMode="email"
            />
            {sent && (
              <>
                <TextField
                  size="sm"
                  label={t(locale, "sixDigitCode")}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                />
                <TextField
                  size="sm"
                  label={t(locale, "newPassword")}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  revealLabel={t(locale, "showPassword")}
                  hideLabel={t(locale, "hidePassword")}
                />
              </>
            )}
          </div>

          {info && (
            <Banner tone="success" size="sm" className="mt-3" title={t(locale, "checkYourEmail")}>
              {info}
            </Banner>
          )}
          {error && (
            <Banner tone="danger" size="sm" className="mt-3" title={t(locale, "resetFailed")}>
              {error}
            </Banner>
          )}

          <Button type="submit" className="mt-4 w-full" disabled={busy || (sent && code.length < 6)}>
            {busy ? t(locale, "working") : sent ? t(locale, "saveNewPassword") : t(locale, "sendResetCode")}
          </Button>

          <p className="mt-3 text-center text-xs text-[var(--text-muted)]">
            <Link href="/login" className="font-semibold text-link">
              {t(locale, "backToLogin")}
            </Link>
          </p>
        </form>
      </div>
    </AuthStage>
  );
}
