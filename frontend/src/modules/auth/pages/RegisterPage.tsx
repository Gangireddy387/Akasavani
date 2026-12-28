"use client";

import "@/styles/04-auth-landing.css";
import "@/styles/09-misc.css";

import Link from "next/link";
import { isGuestPath } from "@/shared/guest/guestRoutes";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { BrandSplash } from "@/shared/components/BrandSplash";
import { AuthStage } from "@/shared/components/AuthStage";
import { BrandWordmark } from "@/shared/components/BrandWordmark";
import { LanguageSwitch } from "@/shared/components/LanguageSwitch";
import { LOCALE_OPTIONS, isLocale } from "@/shared/i18n/locales";
import { tf } from "@/shared/i18n/translations";
import { Banner, Button, Select, TextField } from "@/shared/components/ui";
import { detectLocality, type DeviceLocation } from "@/shared/utils/geolocation";
import { PlaceSearch } from "@/shared/components/PlaceSearch";
import { safeNextPath } from "@/shared/utils/safeNextPath";
import { api } from "@/shared/services/api-client";
import { track } from "@/shared/analytics/analytics";
import {
  EMPTY_PRESS,
  ID_PHOTO_TYPES,
  PressFields,
  idPhotoProblem,
  pressPayload,
} from "@/shared/components/PressFields";

type LocStatus = "idle" | "detecting" | "ok" | "denied" | "manual";
type RegisterStep = "account" | "code" | "details";

export default function RegisterPage() {
  const { register, requestRegisterOtp, locale, setLocale } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));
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
  const [press, setPress] = useState(EMPTY_PRESS);
  const [idPhoto, setIdPhoto] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [step, setStep] = useState<RegisterStep>("account");
  const [busy, setBusy] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [checkingCode, setCheckingCode] = useState(false);
  const [locStatus, setLocStatus] = useState<LocStatus>("idle");
  const [locInfo, setLocInfo] = useState<DeviceLocation | null>(null);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (["state", "district", "mandal", "village"].includes(key)) {
      setLocStatus((s) => (s === "ok" ? "manual" : s));
    }
  }

  const captureLocation = useCallback(async (auto = false) => {
    setLocStatus("detecting");
    setError("");
    const result = await detectLocality();
    if (!result) {
      setLocStatus("denied");
      if (!auto) {
        setError(
          t(locale, "couldNotReadGpsManual"),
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
  }, [locale]);

  useEffect(() => {
    void captureLocation(true);
  }, [captureLocation]);

  useEffect(() => {
    track("signup_started", { from: "register_page" });
  }, []);

  useEffect(() => {
    setForm((prev) => (prev.language === locale ? prev : { ...prev, language: locale }));
  }, [locale]);

  function accountReady() {
    return (
      form.name.trim().length > 1 &&
      form.email.includes("@") &&
      form.password.length >= 8
    );
  }

  async function onSendCode() {
    if (!accountReady()) {
      setError(t(locale, "registerNeedAccount"));
      return;
    }
    setSendingCode(true);
    setError("");
    setInfo("");
    try {
      const result = await requestRegisterOtp(form.email.trim());
      setCodeSent(true);
      setCode("");
      setStep("code");
      setInfo(result.message || t(locale, "checkEmailForCode"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotSendCode"));
    } finally {
      setSendingCode(false);
    }
  }

  async function onCheckCode() {
    if (!/^\d{6}$/.test(code.trim())) {
      setError(t(locale, "registerNeedCode"));
      return;
    }
    setCheckingCode(true);
    setError("");
    try {
      await api.checkRegisterOtp(form.email.trim(), code.trim());
      setStep("details");
      setInfo("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "registerNeedCode"));
    } finally {
      setCheckingCode(false);
    }
  }

  function changeEmail() {
    setStep("account");
    setCodeSent(false);
    setCode("");
    setInfo("");
    setError("");
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (step === "account") {
      await onSendCode();
      return;
    }
    if (step === "code") {
      await onCheckCode();
      return;
    }
    if (!form.state.trim() || !form.district.trim()) {
      setError(t(locale, "stateDistrictRequired"));
      return;
    }
    if (!codeSent || !/^\d{6}$/.test(code.trim())) {
      setError(t(locale, "registerNeedCode"));
      setStep("code");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const token = await register({ ...form, code: code.trim() });
      let destination = nextPath;
      if (form.requestedRole === "reporter") {
        try {
          await api.savePress(token, pressPayload(press));
          if (idPhoto) await api.uploadPressIdPhoto(token, idPhoto);
        } catch {
          // The account exists, so finish the press details from the profile page
          destination = "/app/profile#press";
        }
      }
      router.push(destination);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "registrationFailed"));
      setBusy(false);
    }
  }

  if (busy) {
    return <BrandSplash locale={locale} caption={t(locale, "creatingAccount")} />;
  }

  const locLine =
    locStatus === "detecting"
      ? t(locale, "readingGps")
      : locStatus === "ok"
        ? `${t(locale, "detectedAt")} · ${locInfo?.label || `${form.village || form.mandal}, ${form.district}`}`
        : locStatus === "manual"
          ? t(locale, "editedManually")
          : locStatus === "denied"
            ? t(locale, "gpsUnavailableEnter")
            : t(locale, "preparingLocation");

  return (
    <AuthStage>
      <div className={`auth-shell${step === "details" ? " auth-shell--wide" : ""}`}>
      <form onSubmit={onSubmit} className="glass auth-card auth-card--lifted">
        <div className="auth-side">
          <Link href="/" className="auth-brand">
            <BrandWordmark locale={locale} />
          </Link>
          <LanguageSwitch
            locale={locale}
            onChange={(next) => {
              setLocale(next);
              set("language", next);
            }}
          />
          <h1 className="auth-title">{t(locale, "register")}</h1>
          <p className="auth-sub">
            {step === "details" ? t(locale, "registerSubtitle") : t(locale, "registerAccountHint")}
          </p>
          <ol className="auth-steps" aria-label={t(locale, "register")}>
            {(
              [
                ["account", "registerStepAccount"],
                ["code", "registerStepCode"],
                ["details", "registerStepDetails"],
              ] as const
            ).map(([id, key], index) => {
              const order = { account: 0, code: 1, details: 2 };
              const state =
                step === id ? "is-on" : order[step] > index ? "is-done" : "";
              return (
                <li key={id} className={state}>
                  <span>{index + 1}</span>
                  {t(locale, key)}
                </li>
              );
            })}
          </ol>

          {step === "details" ? (
          <>
          <div className="auth-loc mt-3">
            <p>
              <strong>{t(locale, "location")}</strong>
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
              {locStatus === "detecting" ? t(locale, "detecting") : t(locale, "detect")}
            </Button>
          </div>
          <PlaceSearch
            locale={locale}
            onPick={(place) => {
              setForm((prev) => ({
                ...prev,
                state: place.state || prev.state,
                district: place.district || prev.district,
                mandal: place.mandal || prev.mandal,
                village: place.village || prev.village,
              }));
              setLocStatus("manual");
            }}
          />
          </>
          ) : null}

        </div>

        <div className="mt-4 min-w-0 lg:mt-0">
          {step === "account" ? (
            <div className="grid gap-3">
              <TextField
                size="sm"
                label={t(locale, "fullName")}
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                required
                autoComplete="name"
              />
              <TextField
                size="sm"
                label={t(locale, "email")}
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                required
                inputMode="email"
                autoComplete="email"
              />
              <TextField
                size="sm"
                label={t(locale, "password")}
                type="password"
                value={form.password}
                onChange={(e) => set("password", e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                revealLabel={t(locale, "showPassword")}
                hideLabel={t(locale, "hidePassword")}
                hint={t(locale, "atLeast8Chars")}
              />
              <p className="auth-step-copy">{t(locale, "registerSendCodeHelp")}</p>
              <Button type="submit" className="w-full" disabled={sendingCode}>
                {sendingCode ? t(locale, "sending") : t(locale, "sendRegisterCode")}
              </Button>
            </div>
          ) : null}

          {step === "code" ? (
            <div className="grid gap-3">
              <p className="auth-step-copy">
                {tf(locale, "registerCodeSentTo", { email: form.email.trim() })}
              </p>
              <TextField
                className="auth-code-field"
                size="sm"
                label={t(locale, "registerEmailCode")}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
              />
              {info ? (
                <Banner tone="info" size="sm" title={t(locale, "checkYourEmail")}>
                  {info}
                </Banner>
              ) : null}
              <Button type="submit" className="w-full" disabled={checkingCode || code.length < 6}>
                {checkingCode ? t(locale, "working") : t(locale, "registerContinue")}
              </Button>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={sendingCode || checkingCode}
                  onClick={() => void onSendCode()}
                >
                  {sendingCode ? t(locale, "sending") : t(locale, "resendCode")}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={changeEmail}>
                  {t(locale, "registerChangeEmail")}
                </Button>
              </div>
            </div>
          ) : null}

          {step === "details" ? (
          <div className="auth-grid">
            <Banner tone="success" size="sm" className="span-2" title={t(locale, "registerEmailConfirmed")}>
              {form.email.trim()}
            </Banner>
            <TextField
              className="span-2"
              size="sm"
              label={t(locale, "phoneOptional")}
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
              inputMode="tel"
              autoComplete="tel"
            />

            <div className="span-2 auth-role-pick">
              <p className="auth-role-label">{t(locale, "joinAs")}</p>
              <div className="auth-role-grid" role="radiogroup" aria-label={t(locale, "chooseRole")}>
                {(
                  [
                    {
                      id: "citizen",
                      title: t(locale, "roleCitizen"),
                      hint: t(locale, "citizenHint"),
                    },
                    {
                      id: "reporter",
                      title: t(locale, "roleReporter"),
                      hint: t(locale, "reporterHint"),
                    },
                    {
                      id: "politician",
                      title: t(locale, "rolePolitician"),
                      hint: t(locale, "politicianHint"),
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
                  {tf(locale, "roleExploreNote", {
                    role:
                      form.requestedRole === "reporter"
                        ? t(locale, "roleReporter")
                        : t(locale, "rolePolitician"),
                  })}
                </p>
              )}
            </div>

            {form.requestedRole === "reporter" && (
              <div className="span-2 press-signup">
                <h2>{t(locale, "pressDetails")}</h2>
                <p className="meta !mt-0">{t(locale, "pressSignupHint")}</p>
                <PressFields locale={locale} value={press} onChange={setPress} />
                <label className="press-file">
                  <strong>{t(locale, "pressIdPhoto")}</strong>
                  <input
                    type="file"
                    accept={ID_PHOTO_TYPES}
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      const problem = file ? idPhotoProblem(file, locale) : "";
                      if (problem) e.target.value = "";
                      setError(problem);
                      setIdPhoto(problem ? null : file);
                    }}
                  />
                  <span className="meta !mt-0">{t(locale, "pressPhotoHint")}</span>
                </label>
              </div>
            )}

            <TextField
              size="sm"
              label={t(locale, "state")}
              value={form.state}
              onChange={(e) => set("state", e.target.value)}
              required
              placeholder={t(locale, "detecting")}
            />
            <TextField
              size="sm"
              label={t(locale, "district")}
              value={form.district}
              onChange={(e) => set("district", e.target.value)}
              required
              placeholder={t(locale, "detecting")}
            />
            <TextField
              size="sm"
              label={t(locale, "mandal")}
              value={form.mandal}
              onChange={(e) => set("mandal", e.target.value)}
              placeholder={t(locale, "autoFromGps")}
            />
            <TextField
              size="sm"
              label={t(locale, "village")}
              value={form.village}
              onChange={(e) => set("village", e.target.value)}
              placeholder={t(locale, "autoFromGps")}
            />
            <Select
              className="span-2"
              size="sm"
              label={t(locale, "language")}
              value={form.language}
              onChange={(e) => {
                set("language", e.target.value);
                if (isLocale(e.target.value)) setLocale(e.target.value);
              }}
              options={LOCALE_OPTIONS.map((o) => ({ value: o.code, label: o.label }))}
            />
          </div>
          ) : null}

          {error && (
            <Banner
              tone="danger"
              size="sm"
              className="mt-3"
              title={step === "details" ? t(locale, "couldNotJoin") : undefined}
            >
              {error}
            </Banner>
          )}

          {step === "details" ? (
            <>
              <p className="auth-step-copy">{t(locale, "registerJoinHint")}</p>
              <Button
                type="submit"
                className="mt-4 w-full"
                size="md"
                disabled={busy || locStatus === "detecting"}
              >
                {busy ? t(locale, "creating") : t(locale, "register")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="mt-2 w-full"
                onClick={() => {
                  setStep("code");
                  setError("");
                }}
              >
                {t(locale, "registerBack")}
              </Button>
            </>
          ) : null}

          <p className="mt-3 text-center text-xs text-[var(--text-muted)]">
            {t(locale, "alreadyJoined")}{" "}
            <Link
              href={nextPath === "/app" ? "/login" : `/login?next=${encodeURIComponent(nextPath)}`}
              className="font-semibold text-[var(--sky)]"
            >
              {t(locale, "login")}
            </Link>
          </p>
          <p className="mt-2 text-center text-xs">
            <Link
              href={isGuestPath(nextPath) ? nextPath : "/app"}
              className="font-semibold text-[var(--sky)]"
            >
              {t(locale, "browseAsGuest")}
            </Link>
          </p>
          <p className="mt-2 text-center text-xs text-[var(--text-muted)]">
            <Link href="/privacy">{t(locale, "privacy")}</Link>
            {" · "}
            <Link href="/terms">{t(locale, "terms")}</Link>
            {" · "}
            <Link href="/community-guidelines">{t(locale, "communityGuidelines")}</Link>
          </p>
        </div>
      </form>
      </div>
    </AuthStage>
  );
}
