"use client";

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

export default function LoginPage() {
  const { login, locale } = useAuth();
  const router = useRouter();
  const [phone, setPhone] = useState("9876543210");
  const [password, setPassword] = useState("password123");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSplash, setShowSplash] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setShowSplash(true);
    const started = Date.now();
    try {
      await login(phone, password);
      const wait = Math.max(0, LOGIN_BRAND_MIN_MS - (Date.now() - started));
      await new Promise((r) => setTimeout(r, wait));
      router.push("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
      setBusy(false);
      setShowSplash(false);
    }
  }

  if (showSplash) {
    return <BrandSplash locale={locale} caption="Signing you in…" />;
  }

  return (
    <AuthStage>
      <div className="auth-shell">
        <form onSubmit={onSubmit} className="glass auth-card auth-card--lifted">
          <Link href="/" className="auth-brand">
            <BrandWordmark locale={locale} />
          </Link>
          <h1 className="auth-title">{t(locale, "login")}</h1>
          <p className="auth-sub">{t(locale, "demoHint")}</p>

          <Banner tone="info" size="sm" className="mt-3" title="Location on login">
            Allow GPS when prompted so we know where you signed in from.
          </Banner>

          <div className="mt-3 grid gap-2.5">
            <TextField
              size="sm"
              label="Phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              inputMode="tel"
              autoComplete="tel"
            />
            <TextField
              size="sm"
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>

          {error && (
            <Banner tone="danger" size="sm" className="mt-3" title="Login failed">
              {error}
            </Banner>
          )}

          <Button type="submit" className="mt-4 w-full" disabled={busy}>
            {t(locale, "login")}
          </Button>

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
