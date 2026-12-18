"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { BrandSplash } from "@/shared/components/BrandSplash";
import { AuthStage } from "@/shared/components/AuthStage";
import { BrandWordmark } from "@/shared/components/BrandWordmark";
import { Banner, Button, Select, TextField } from "@/shared/components/ui";
import { detectLocality, type DeviceLocation } from "@/shared/utils/geolocation";

type LocStatus = "idle" | "detecting" | "ok" | "denied" | "manual";

export default function RegisterPage() {
  const { register, locale } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    requestedRole: "citizen",
    state: "",
    district: "",
    mandal: "",
    village: "",
    language: "en",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [locStatus, setLocStatus] = useState<LocStatus>("idle");
  const [locInfo, setLocInfo] = useState<DeviceLocation | null>(null);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (["state", "district", "mandal", "village"].includes(key)) {
      setLocStatus((s) => (s === "ok" ? "manual" : s));
    }
  }

  async function captureLocation(auto = false) {
    setLocStatus("detecting");
    setError("");
    const result = await detectLocality();
    if (!result) {
      setLocStatus("denied");
      if (!auto) {
        setError(
          "Could not read GPS. Allow location in the browser, or type your place manually.",
        );
      }
      return;
    }

    const { location } = result;
    const { locality } = location;
    setLocInfo(location);
    setForm((prev) => ({
      ...prev,
      state: locality.state || prev.state || "Andhra Pradesh",
      district: locality.district || prev.district,
      mandal: locality.mandal || prev.mandal,
      village: locality.village || prev.village,
    }));
    setLocStatus("ok");
  }

  useEffect(() => {
    void captureLocation(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once on mount
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.state.trim() || !form.district.trim()) {
      setError("State and district are required. Detect location or fill them in.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await register(form);
      router.push("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
      setBusy(false);
    }
  }

  if (busy) {
    return <BrandSplash locale={locale} caption="Creating your account…" />;
  }

  const locLine =
    locStatus === "detecting"
      ? "Reading GPS…"
      : locStatus === "ok"
        ? `Detected · ${locInfo?.label || `${form.village || form.mandal}, ${form.district}`}`
        : locStatus === "manual"
          ? "Edited manually · still saved with your account"
          : locStatus === "denied"
            ? "GPS unavailable · enter locality below"
            : "Preparing location…";

  return (
    <AuthStage>
      <div className="auth-shell auth-shell--wide">
      <form onSubmit={onSubmit} className="glass auth-card auth-card--lifted">
        <div className="auth-side">
          <Link href="/" className="auth-brand">
            <BrandWordmark locale={locale} />
          </Link>
          <h1 className="auth-title">{t(locale, "register")}</h1>
          <p className="auth-sub">
            GPS fills your locality so the feed starts in your mandal.
          </p>

          <div className="auth-loc mt-3">
            <p>
              <strong>Location</strong>
              <br />
              {locLine}
              {locInfo?.accuracy != null && locStatus === "ok" && (
                <>
                  <br />±{Math.round(locInfo.accuracy)} m
                </>
              )}
            </p>
            <Button
              type="button"
              variant={locStatus === "ok" ? "ghost" : "primary"}
              size="sm"
              disabled={locStatus === "detecting"}
              onClick={() => void captureLocation(false)}
            >
              {locStatus === "detecting" ? "Detecting…" : "Detect"}
            </Button>
          </div>

          <p className="mt-4 hidden text-sm text-[var(--text-muted)] lg:block">
            Already joined?{" "}
            <Link href="/login" className="font-semibold text-[var(--sky)]">
              {t(locale, "login")}
            </Link>
          </p>
        </div>

        <div className="mt-4 min-w-0 lg:mt-0">
          <div className="auth-grid">
            <TextField
              className="span-2"
              size="sm"
              label="Full name"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              required
              autoComplete="name"
            />
            <TextField
              size="sm"
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
              required
              inputMode="email"
              autoComplete="email"
            />
            <TextField
              size="sm"
              label="Password"
              type="password"
              value={form.password}
              onChange={(e) => set("password", e.target.value)}
              required
              minLength={6}
              autoComplete="new-password"
            />
            <TextField
              className="span-2"
              size="sm"
              label="Phone (optional)"
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
              inputMode="tel"
              autoComplete="tel"
            />

            <div className="span-2 auth-role-pick">
              <p className="auth-role-label">I want to join as</p>
              <div className="auth-role-grid" role="radiogroup" aria-label="Choose role">
                {(
                  [
                    {
                      id: "citizen",
                      title: "Citizen",
                      hint: "Read feed, chat, civic, jobs — ready now",
                    },
                    {
                      id: "reporter",
                      title: "Reporter",
                      hint: "Post local news — needs super admin approval",
                    },
                    {
                      id: "politician",
                      title: "Politician",
                      hint: "Circles & scheduled live — needs approval",
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={form.requestedRole === opt.id}
                    className={`auth-role-card ${form.requestedRole === opt.id ? "is-on" : ""}`}
                    onClick={() => set("requestedRole", opt.id)}
                  >
                    <strong>{opt.title}</strong>
                    <span>{opt.hint}</span>
                  </button>
                ))}
              </div>
              {form.requestedRole !== "citizen" && (
                <p className="auth-role-note">
                  You can explore as a citizen immediately. Super admin must approve{" "}
                  {form.requestedRole === "reporter" ? "reporter" : "politician"} access.
                </p>
              )}
            </div>

            <TextField
              size="sm"
              label="State"
              value={form.state}
              onChange={(e) => set("state", e.target.value)}
              required
              placeholder="Detecting…"
            />
            <TextField
              size="sm"
              label="District"
              value={form.district}
              onChange={(e) => set("district", e.target.value)}
              required
              placeholder="Detecting…"
            />
            <TextField
              size="sm"
              label="Mandal"
              value={form.mandal}
              onChange={(e) => set("mandal", e.target.value)}
              placeholder="Auto from GPS"
            />
            <TextField
              size="sm"
              label="Village"
              value={form.village}
              onChange={(e) => set("village", e.target.value)}
              placeholder="Auto from GPS"
            />
            <Select
              className="span-2"
              size="sm"
              label="Language"
              value={form.language}
              onChange={(e) => set("language", e.target.value)}
              options={[
                { value: "en", label: "English" },
                { value: "te", label: "తెలుగు" },
                { value: "hi", label: "हिन्दी" },
              ]}
            />
          </div>

          {error && (
            <Banner tone="danger" size="sm" className="mt-3" title="Could not join">
              {error}
            </Banner>
          )}

          <Button
            type="submit"
            className="mt-4 w-full"
            size="md"
            disabled={busy || locStatus === "detecting"}
          >
            {busy ? "Creating…" : t(locale, "register")}
          </Button>

          <p className="mt-3 text-center text-xs text-[var(--text-muted)] lg:hidden">
            Already joined?{" "}
            <Link href="/login" className="font-semibold text-[var(--sky)]">
              {t(locale, "login")}
            </Link>
          </p>
        </div>
      </form>
      </div>
    </AuthStage>
  );
}
