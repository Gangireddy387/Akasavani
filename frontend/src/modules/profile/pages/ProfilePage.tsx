"use client";

import "@/styles/07-chat.css";
import "@/styles/09-misc.css";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/AuthProvider";
import { useAppearance } from "@/shared/providers/AppearanceProvider";
import { api } from "@/shared/services/api-client";
import { t, tf, type DictKey } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import Link from "next/link";
import { detectLocality, type DeviceLocation } from "@/shared/utils/geolocation";
import { PlaceSearch } from "@/shared/components/PlaceSearch";
import { DeleteAccountForm } from "@/modules/auth/components/DeleteAccountForm";
import { canManageReporters, canPublishFeed, roleLabel } from "@/shared/utils/roles";
import { trustBadgeLabel } from "@/shared/utils/trustBadge";
import {
  AppearancePicker,
  Banner,
  Button,
  Checkbox,
  Chip,
  PageHeader,
  Panel,
  ProfilePhotoEditor,
  TextArea,
  TextField,
} from "@/shared/components/ui";

import { resolveMediaUrl as mediaUrl } from "@/shared/utils/mediaUrl";
import {
  FEED_CONTENT_OPTIONS,
  readFeedContentPrefs,
  writeFeedContentPrefs,
  type FeedContentKey,
  type FeedContentPrefs,
} from "@/shared/feed/preferences";
import {
  ABOUT_PRESET_KEYS,
  CHAT_THEMES,
  normalizeChatTheme,
  type ChatThemeId,
} from "@/shared/chat/themes";
import {
  RINGTONE_IDS,
  normalizeRingtone,
  playRingtoneOnce,
  ringtoneLengthMs,
  type RingtoneId,
} from "@/shared/chat/ringtones";
import { ProfilePressPanel } from "../components/ProfilePressPanel";
import { ProfileSafetyPanel } from "../components/ProfileSafetyPanel";

type LocStatus = "idle" | "detecting" | "ok" | "denied" | "manual";
type FeedScope = "district" | "mandal" | "all";

const FEED_SCOPE_KEY = "akasavani_feed_scope";

const FEED_CONTENT_LABELS: Record<FeedContentKey, DictKey> = {
  posts: "newsAndPosts",
  jobs: "jobsChip",
  events: "events",
  civic: "civicChip",
  live: "livePressChip",
  alerts: "alertsChip",
  classifieds: "classifiedsChip",
};

const CHAT_THEME_LABELS: Record<ChatThemeId, DictKey> = {
  leaf: "themeLeaf",
  classic: "themeClassic",
  ocean: "themeOcean",
  dusk: "themeDusk",
  warm: "themeSunset",
  night: "themeNight",
};

const CHAT_THEME_HINTS: Record<ChatThemeId, DictKey> = {
  leaf: "chatThemeLeafHint",
  classic: "chatThemeClassicHint",
  ocean: "chatThemeOceanHint",
  dusk: "chatThemeDuskHint",
  warm: "chatThemeSunsetHint",
  night: "chatThemeNightHint",
};

const RINGTONE_LABELS: Record<RingtoneId, DictKey> = {
  classic: "toneClassic",
  nokia: "toneNokia",
  marimba: "toneMarimba",
  chime: "toneChime",
  pulse: "tonePulse",
};

const RINGTONE_HINTS: Record<RingtoneId, DictKey> = {
  classic: "toneClassicHint",
  nokia: "toneNokiaHint",
  marimba: "toneMarimbaHint",
  chime: "toneChimeHint",
  pulse: "tonePulseHint",
};

function readFeedScope(): FeedScope {
  if (typeof window === "undefined") return "district";
  const saved = localStorage.getItem(FEED_SCOPE_KEY);
  if (saved === "district" || saved === "mandal" || saved === "all") return saved;
  return "district";
}

export default function ProfilePage() {
  const {
    user,
    token,
    locale,
    updateProfile,
    changePassword,
    logout,
    setLocale,
    loadSampleData,
    clearSampleData,
  } = useAuth();
  const { appearance, scheme, setAppearance, setScheme } = useAppearance();
  const router = useRouter();
  const photoRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    name: "",
    phone: "",
    bio: "",
    avatar: "",
    upiVpa: "",
    upiName: "",
    state: "",
    district: "",
    mandal: "",
    village: "",
    language: "en" as Locale,
    chatTheme: "leaf" as ChatThemeId,
    chatPeopleScope: "village" as "village" | "mandal" | "district",
    chatMessagePrivacy: "everyone" as "everyone" | "contacts" | "nobody",
    chatReadReceipts: true,
    chatShowAbout: true,
    chatShowPhoto: true,
    chatRingtone: "classic" as RingtoneId,
  });
  const [feedScope, setFeedScope] = useState<FeedScope>("district");
  const [feedContent, setFeedContent] = useState<FeedContentPrefs>(readFeedContentPrefs);
  const [locStatus, setLocStatus] = useState<LocStatus>("idle");
  const [locInfo, setLocInfo] = useState<DeviceLocation | null>(null);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoDraft, setPhotoDraft] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [saved, setSaved] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [notifyState, setNotifyState] = useState<"default" | "granted" | "denied">("default");
  const [previewingTone, setPreviewingTone] = useState<RingtoneId | null>(null);
  const previewAudioRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    setFeedScope(readFeedScope());
    setFeedContent(readFeedContentPrefs());
    void import("@/shared/notifications/browserNotify").then((m) => {
      setNotifyState(m.getNotifyPref());
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    setForm({
      name: user.name || "",
      phone: user.phone || "",
      bio: user.bio || "",
      avatar: user.avatar || "",
      upiVpa: user.upiVpa || "",
      upiName: user.upiName || "",
      state: user.location.state || "",
      district: user.location.district || "",
      mandal: user.location.mandal || "",
      village: user.location.village || "",
      language: user.language || "en",
      chatTheme: normalizeChatTheme(user.chatTheme),
      chatPeopleScope:
        user.chatPeopleScope === "mandal" || user.chatPeopleScope === "district"
          ? user.chatPeopleScope
          : "village",
      chatMessagePrivacy:
        user.chatMessagePrivacy === "contacts" || user.chatMessagePrivacy === "nobody"
          ? user.chatMessagePrivacy
          : "everyone",
      chatReadReceipts: user.chatReadReceipts !== false,
      chatShowAbout: user.chatShowAbout !== false,
      chatShowPhoto: user.chatShowPhoto !== false,
      chatRingtone: normalizeRingtone(user.chatRingtone),
    });
  }, [user]);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        void previewAudioRef.current.close().catch(() => undefined);
        previewAudioRef.current = null;
      }
    };
  }, []);

  function previewRingtone(id: RingtoneId) {
    try {
      if (previewAudioRef.current) {
        void previewAudioRef.current.close().catch(() => undefined);
      }
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      previewAudioRef.current = ctx;
      void ctx.resume().catch(() => undefined);
      playRingtoneOnce(ctx, id);
      setPreviewingTone(id);
      window.setTimeout(() => {
        setPreviewingTone((cur) => (cur === id ? null : cur));
      }, ringtoneLengthMs(id));
    } catch {
      setError(t(locale, "couldNotPlayRingtone"));
    }
  }

  const avatarPreview = useMemo(() => {
    if (form.avatar.trim()) return mediaUrl(form.avatar.trim());
    if (user) return `https://i.pravatar.cc/150?u=${user.id}`;
    return "";
  }, [form.avatar, user]);

  function onPickPhoto(file: File | null) {
    if (!file || !token) return;
    if (!file.type.startsWith("image/") && !/\.jfif$/i.test(file.name)) {
      setError(t(locale, "choosePhoto"));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError(t(locale, "photoTooLarge"));
      return;
    }
    setError("");
    setPhotoDraft(file);
    if (photoRef.current) photoRef.current.value = "";
  }

  async function onApplyPhoto(framedDataUrl: string) {
    if (!token) return;
    setPhotoBusy(true);
    setError("");
    setSaved(false);
    try {
      const uploaded = await api.uploadImage(token, framedDataUrl, `avatar-${Date.now()}`);
      set("avatar", uploaded.url);
      setPhotoDraft(null);
      setStatus(t(locale, "photoUpdatedSave"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUploadPhoto"));
    } finally {
      setPhotoBusy(false);
    }
  }

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
    if (["state", "district", "mandal", "village"].includes(key)) {
      setLocStatus((s) => (s === "ok" ? "manual" : s));
    }
  }

  async function captureLocation() {
    setLocStatus("detecting");
    setError("");
    const result = await detectLocality();
    if (!result) {
      setLocStatus("denied");
      setError(t(locale, "couldNotReadGpsProfile"));
      return;
    }
    const { location } = result;
    setLocInfo(location);
    setForm((prev) => ({
      ...prev,
      state: location.locality.state || prev.state,
      district: location.locality.district || prev.district,
      mandal: location.locality.mandal || prev.mandal,
      village: location.locality.village || prev.village,
    }));
    setLocStatus("ok");
    setSaved(false);
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !form.state.trim() || !form.district.trim()) {
      setError(t(locale, "nameStateDistrictRequired"));
      return;
    }
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await updateProfile({
        name: form.name.trim(),
        phone: form.phone.trim(),
        bio: form.bio.trim(),
        avatar: form.avatar.trim(),
        upiVpa: form.upiVpa.trim(),
        upiName: form.upiName.trim(),
        state: form.state.trim(),
        district: form.district.trim(),
        mandal: form.mandal.trim(),
        village: form.village.trim(),
        language: form.language,
        appearance,
        colorScheme: scheme,
        chatTheme: form.chatTheme,
        chatPeopleScope: form.chatPeopleScope,
        chatMessagePrivacy: form.chatMessagePrivacy,
        chatReadReceipts: form.chatReadReceipts,
        chatShowAbout: form.chatShowAbout,
        chatShowPhoto: form.chatShowPhoto,
        chatRingtone: form.chatRingtone,
        location: locInfo
          ? { lat: locInfo.lat, lng: locInfo.lng, label: locInfo.label }
          : null,
      });
      setLocale(form.language);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotSaveProfile"));
    } finally {
      setBusy(false);
    }
  }

  if (!user) return null;

  const locLine =
    locStatus === "detecting"
      ? t(locale, "readingGps")
      : locStatus === "ok"
        ? tf(locale, "gpsUpdated", { place: locInfo?.label || form.district })
        : locStatus === "manual"
          ? t(locale, "localityEdited")
          : locStatus === "denied"
            ? t(locale, "gpsUnavailableEdit")
            : t(locale, "detectToRefresh");

  return (
    <div className="page-stack profile-page">
      <PageHeader
        title={t(locale, "profile")}
        subtitle={t(locale, "profileSubtitle")}
        actions={
          <Button type="submit" form="profile-settings-form" size="sm" disabled={busy}>
            {busy ? t(locale, "saving") : t(locale, "saveProfile")}
          </Button>
        }
      />

      <form id="profile-settings-form" onSubmit={onSave} className="page-stack profile-settings-form">
        <Panel>
          <div className="profile-hero flex flex-wrap items-center gap-4">
            <div className="profile-photo-wrap">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={avatarPreview}
                alt=""
                className="profile-photo-img"
              />
              <input
                ref={photoRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp,.jfif"
                className="chat-visually-hidden"
                onChange={(e) => onPickPhoto(e.target.files?.[0] || null)}
              />
              <Button
                type="button"
                size="sm"
                variant="tonal"
                disabled={photoBusy || busy || !token}
                onClick={() => photoRef.current?.click()}
              >
                {photoBusy ? t(locale, "uploading") : t(locale, "uploadPhoto")}
              </Button>
              <p className="meta !mt-0 text-center">{t(locale, "previewResize")}</p>
            </div>
            <div className="profile-hero-info min-w-0 flex-1">
              <h2 className="text-[length:var(--fs-lg)] font-bold text-[var(--text)]">
                {form.name || user.name}
              </h2>
              <p className="meta !mt-1">
                {user.email || user.phone} · {roleLabel(user.role, locale)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(() => {
                  const badge = trustBadgeLabel({
                    verified: user.verified,
                    verifiedLocked: user.verifiedLocked,
                    trustScore: user.trustScore,
                    role: user.role,
                  }, locale);
                  if (badge.kind === "new") return null;
                  return (
                    <Chip
                      tone={badge.kind === "rising" ? "tertiary" : "success"}
                      title={badge.title}
                    >
                      {badge.kind === "verified"
                        ? t(locale, "verified")
                        : badge.kind === "trusted"
                          ? t(locale, "trusted")
                          : badge.label}
                      {badge.kind === "rising" ? ` · ${user.trustScore ?? 0}` : ""}
                    </Chip>
                  );
                })()}
                <Chip tone="primary">{form.language.toUpperCase()}</Chip>
                <Chip tone={canPublishFeed(user) ? "success" : "tertiary"}>
                  {canPublishFeed(user) ? t(locale, "canPost") : t(locale, "readFeed")}
                </Chip>
              </div>
              <div className="trust-meter mt-3" title={t(locale, "trustScoreHint")}>
                <div className="trust-meter-head">
                  <span>{t(locale, "trustScore")}</span>
                  <strong>{user.trustScore ?? 0}/100</strong>
                </div>
                <div className="trust-meter-track" aria-hidden>
                  <span
                    className="trust-meter-fill"
                    style={{ width: `${Math.min(100, Math.max(0, user.trustScore ?? 0))}%` }}
                  />
                </div>
                <p className="meta !mt-1">{t(locale, "trustHint")}</p>
              </div>
              {canManageReporters(user) && (
                <Link href="/app/admin" className="btn btn-tonal mt-3 inline-flex">
                  {t(locale, "manageReporters")}
                </Link>
              )}
              <p className="meta mt-2">
                {t(locale, "photoSaveHint")}
              </p>
            </div>
          </div>

          <ProfilePhotoEditor
            open={Boolean(photoDraft)}
            file={photoDraft}
            busy={photoBusy}
            onCancel={() => setPhotoDraft(null)}
            onApply={onApplyPhoto}
          />

          <div className="field-grid cols-2 mt-5">
            <TextField
              className="span-2"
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
              value={user.email}
              disabled
              hint={t(locale, "emailLoginHint")}
            />
            <TextField
              size="sm"
              label={t(locale, "phone")}
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
              inputMode="tel"
              autoComplete="tel"
              hint={t(locale, "phoneLoginHint")}
            />
            <TextField
              size="sm"
              label={t(locale, "upiIdTips")}
              value={form.upiVpa}
              onChange={(e) => set("upiVpa", e.target.value)}
              placeholder="name@upi"
              hint={t(locale, "upiTipsHint")}
            />
            <TextField
              size="sm"
              label={t(locale, "upiDisplayName")}
              value={form.upiName}
              onChange={(e) => set("upiName", e.target.value)}
              placeholder={t(locale, "payeeNameUpi")}
            />
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">{t(locale, "about")}</h2>
          </div>
          <p className="meta !mt-0">
            {t(locale, "aboutHint")}
          </p>
          <TextArea
            className="mt-3"
            size="sm"
            label={t(locale, "yourAbout")}
            value={form.bio}
            onChange={(e) => set("bio", e.target.value)}
            maxLength={140}
            rows={2}
            placeholder={t(locale, "aboutPlaceholder")}
            hint={`${form.bio.length}/140`}
          />
          <div className="about-presets mt-3" role="group" aria-label={t(locale, "aboutPresets")}>
            {ABOUT_PRESET_KEYS.map((key) => {
              const preset = t(locale, key);
              return (
              <button
                key={key}
                type="button"
                className={`about-preset ${form.bio === preset ? "is-active" : ""}`}
                onClick={() => set("bio", preset)}
              >
                {preset}
              </button>
              );
            })}
          </div>
        </Panel>

        {user.role === "reporter" ||
        (user.roleStatus === "pending" && user.requestedRole === "reporter") ? (
          <ProfilePressPanel token={token} />
        ) : null}

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">{t(locale, "chatPrivacy")}</h2>
          </div>
          <p className="meta !mt-0">
            {t(locale, "chatPrivacyHint")}
          </p>

          <h3 className="section-label mt-4">{t(locale, "peopleListArea")}</h3>
          <p className="meta !mt-0">{t(locale, "peopleListHint")}</p>
          <div className="chat-privacy-row mt-2" role="radiogroup" aria-label={t(locale, "peopleListArea")}>
            {(
              [
                ["village", form.village || t(locale, "myVillage")],
                ["mandal", form.mandal || t(locale, "myMandal")],
                ["district", form.district || t(locale, "myDistrict")],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={form.chatPeopleScope === key}
                className={`chat-privacy-choice ${
                  form.chatPeopleScope === key ? "is-active" : ""
                }`}
                onClick={() => set("chatPeopleScope", key)}
              >
                {label}
              </button>
            ))}
          </div>

          <h3 className="section-label mt-4">{t(locale, "whoCanMessage")}</h3>
          <div className="chat-privacy-row mt-2" role="radiogroup" aria-label={t(locale, "whoCanMessage")}>
            {(
              [
                ["everyone", t(locale, "anyoneInArea")],
                ["contacts", t(locale, "onlyExistingChats")],
                ["nobody", t(locale, "nobodyNew")],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={form.chatMessagePrivacy === key}
                className={`chat-privacy-choice ${
                  form.chatMessagePrivacy === key ? "is-active" : ""
                }`}
                onClick={() => set("chatMessagePrivacy", key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="chat-privacy-toggles mt-4">
            <Checkbox
              label={t(locale, "readReceipts")}
              checked={form.chatReadReceipts}
              onChange={(e) => set("chatReadReceipts", e.target.checked)}
            />
            <Checkbox
              label={t(locale, "showAboutChats")}
              checked={form.chatShowAbout}
              onChange={(e) => set("chatShowAbout", e.target.checked)}
            />
            <Checkbox
              label={t(locale, "showPhotoChats")}
              checked={form.chatShowPhoto}
              onChange={(e) => set("chatShowPhoto", e.target.checked)}
            />
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">{t(locale, "password")}</h2>
          </div>
          <p className="meta !mt-0">{t(locale, "passwordChangeHint")}</p>
          <div className="mt-3 grid gap-2">
            <TextField
              size="sm"
              label={t(locale, "currentPassword")}
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              revealLabel={t(locale, "showPassword")}
              hideLabel={t(locale, "hidePassword")}
            />
            <TextField
              size="sm"
              label={t(locale, "newPassword")}
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              autoComplete="new-password"
              revealLabel={t(locale, "showPassword")}
              hideLabel={t(locale, "hidePassword")}
            />
            <Button
              type="button"
              size="sm"
              disabled={passwordBusy || currentPassword.length < 1 || newPassword.length < 8}
              onClick={() => {
                void (async () => {
                  setPasswordBusy(true);
                  setError("");
                  try {
                    await changePassword(currentPassword, newPassword);
                    setCurrentPassword("");
                    setNewPassword("");
                    setStatus(t(locale, "passwordUpdated"));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : t(locale, "couldNotChangePassword"));
                  } finally {
                    setPasswordBusy(false);
                  }
                })();
              }}
            >
              {passwordBusy ? t(locale, "saving") : t(locale, "changePassword")}
            </Button>
          </div>
        </Panel>

        <ProfileSafetyPanel token={token} />

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">{t(locale, "chatTheme")}</h2>
          </div>
          <p className="meta !mt-0">
            {t(locale, "chatThemeHint")}
          </p>
          <div className="chat-theme-grid mt-3" role="radiogroup" aria-label={t(locale, "chatTheme")}>
            {CHAT_THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                role="radio"
                aria-checked={form.chatTheme === theme.id}
                className={`chat-theme-card theme-${theme.id} ${
                  form.chatTheme === theme.id ? "is-active" : ""
                }`}
                onClick={() => {
                  set("chatTheme", theme.id);
                  setAppearance(theme.appearance);
                  setScheme(theme.id === "night" ? "dark" : "light");
                }}
              >
                <span className="chat-theme-preview" aria-hidden>
                  <span className="chat-theme-bubble theirs" />
                  <span className="chat-theme-bubble mine" />
                </span>
                <strong>{t(locale, CHAT_THEME_LABELS[theme.id])}</strong>
                <em>{t(locale, CHAT_THEME_HINTS[theme.id])}</em>
              </button>
            ))}
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">{t(locale, "notifications")}</h2>
          </div>
          <p className="meta !mt-0">{t(locale, "notificationsHint")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="tonal"
              onClick={() => {
                void (async () => {
                  const { requestNotifyPermission, getNotifyPref } = await import(
                    "@/shared/notifications/browserNotify"
                  );
                  const next = await requestNotifyPermission();
                  if (next === "granted" && token) {
                    const { subscribeWebPush } = await import("@/shared/pwa/registerPwa");
                    await subscribeWebPush(token);
                  }
                  setStatus(
                    next === "granted"
                      ? t(locale, "notificationsOn")
                      : next === "denied"
                        ? t(locale, "notificationsDenied")
                        : t(locale, "notificationsOff"),
                  );
                  setNotifyState(getNotifyPref());
                })();
              }}
            >
              {notifyState === "granted"
                ? t(locale, "notificationsOn")
                : t(locale, "enableNotifications")}
            </Button>
            {notifyState === "granted" && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  void import("@/shared/notifications/browserNotify").then((m) => {
                    m.disableNotifyPreference();
                    setNotifyState("denied");
                    setStatus(t(locale, "notificationsOff"));
                  });
                }}
              >
                {t(locale, "notificationsOff")}
              </Button>
            )}
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">{t(locale, "callRingtone")}</h2>
          </div>
          <p className="meta !mt-0">
            {t(locale, "ringtoneHint")}
          </p>
          <div className="ringtone-grid mt-3" role="radiogroup" aria-label={t(locale, "callRingtone")}>
            {RINGTONE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={form.chatRingtone === id}
                className={`ringtone-card ${
                  form.chatRingtone === id ? "is-active" : ""
                } ${previewingTone === id ? "is-playing" : ""}`}
                onClick={() => {
                  set("chatRingtone", id);
                  previewRingtone(id);
                }}
              >
                <span className="ringtone-card-icon" aria-hidden>
                  {id === "nokia" ? "📱" : "🔔"}
                </span>
                <span className="ringtone-card-text">
                  <strong>{t(locale, RINGTONE_LABELS[id])}</strong>
                  <em>{t(locale, RINGTONE_HINTS[id])}</em>
                </span>
                <span className="ringtone-card-play">
                  {previewingTone === id ? t(locale, "playingTone") : t(locale, "preview")}
                </span>
              </button>
            ))}
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">{t(locale, "locality")}</h2>
          </div>
          <p className="meta !mt-0">{locLine}</p>

          <div className="action-row mt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={locStatus === "detecting" || busy}
              onClick={() => void captureLocation()}
            >
              {locStatus === "detecting" ? t(locale, "working") : t(locale, "detectFromGps")}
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
              setSaved(false);
            }}
          />

          <div className="field-grid cols-2 mt-3">
            <TextField
              size="sm"
              label={t(locale, "state")}
              value={form.state}
              onChange={(e) => set("state", e.target.value)}
              required
            />
            <TextField
              size="sm"
              label={t(locale, "district")}
              value={form.district}
              onChange={(e) => set("district", e.target.value)}
              required
            />
            <TextField
              size="sm"
              label={t(locale, "mandal")}
              value={form.mandal}
              onChange={(e) => set("mandal", e.target.value)}
            />
            <TextField
              size="sm"
              label={t(locale, "village")}
              value={form.village}
              onChange={(e) => set("village", e.target.value)}
            />
          </div>

          {user.lastLocationLabel && (
            <Banner tone="info" className="mt-4" title={t(locale, "lastLoginLocation")}>
              {user.lastLocationLabel}
              {user.lastLoginAt ? ` · ${new Date(user.lastLoginAt).toLocaleString()}` : ""}
            </Banner>
          )}

          <p className="meta mt-3">{tf(locale, "joinedCircles", { n: user.joinedCircleIds.length })}</p>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">{t(locale, "language")}</h2>
          </div>
          <p className="meta !mt-0">
            {t(locale, "languageHint")}
          </p>
          <div className="lang-choice-row mt-3" role="radiogroup" aria-label={t(locale, "appLanguage")}>
            {(
              [
                ["en", "English", "EN"],
                ["te", "తెలుగు", "తె"],
                ["hi", "हिन्दी", "हि"],
              ] as [Locale, string, string][]
            ).map(([code, label, short]) => (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={form.language === code}
                className={`lang-choice ${form.language === code ? "is-active" : ""}`}
                onClick={() => {
                  set("language", code);
                  setLocale(code);
                }}
              >
                <span className="lang-choice-short">{short}</span>
                <span className="lang-choice-label">{label}</span>
              </button>
            ))}
          </div>
          <p className="meta mt-2">{t(locale, "saveLanguageHint")}</p>
        </Panel>

        <Panel>
          <AppearancePicker />
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">{t(locale, "sampleDataTour")}</h2>
          </div>
          <p className="meta !mt-0">
            {t(locale, "sampleTourHint")}
          </p>
          <div className="action-row mt-3">
            {user.sampleDataActive ? (
              <Button
                type="button"
                size="sm"
                variant="tonal"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await clearSampleData();
                    setStatus(t(locale, "sampleRemoved"));
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : t(locale, "couldNotRemoveSample"),
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t(locale, "removeSampleData")}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await loadSampleData();
                    setStatus(t(locale, "sampleLoaded"));
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : t(locale, "couldNotLoadSample"),
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t(locale, "loadSampleData")}
              </Button>
            )}
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">{t(locale, "feedSettings")}</h2>
          </div>
          <p className="meta !mt-0">
            {t(locale, "feedSettingsHint")}
          </p>
          <div className="feed-settings-scope mt-3" role="group" aria-label={t(locale, "feedArea")}>
            {(
              [
                ["district", form.district || user.location.district || t(locale, "district")],
                ["mandal", form.mandal || user.location.mandal || t(locale, "mandal")],
                ["all", t(locale, "allAreas")],
              ] as [FeedScope, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`scope-btn ${feedScope === key ? "is-active" : ""}`}
                onClick={() => {
                  setFeedScope(key);
                  localStorage.setItem(FEED_SCOPE_KEY, key);
                  window.dispatchEvent(new Event("akasavani-feed-scope"));
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="meta mt-3">
            {t(locale, "currentFeed")}{" "}
            {feedScope === "all"
              ? t(locale, "allAreas")
              : feedScope === "mandal"
                ? form.mandal || user.location.mandal || t(locale, "mandal")
                : form.district || user.location.district || t(locale, "district")}
          </p>

          <h3 className="section-label mt-5">{t(locale, "whatToShowInFeed")}</h3>
          <p className="meta !mt-0">
            {t(locale, "feedContentHint")}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {FEED_CONTENT_OPTIONS.map((opt) => (
              <Checkbox
                key={opt.key}
                label={t(locale, FEED_CONTENT_LABELS[opt.key])}
                checked={feedContent[opt.key]}
                onChange={(e) => {
                  const next = { ...feedContent, [opt.key]: e.target.checked };
                  setFeedContent(next);
                  writeFeedContentPrefs(next);
                }}
              />
            ))}
          </div>
        </Panel>

        {error && (
          <Banner tone="danger" size="sm" title={t(locale, "couldNotSave")}>
            {error}
          </Banner>
        )}
        {status && (
          <Banner tone="success" size="sm" title={t(locale, "notifications")}>
            {status}
          </Banner>
        )}
        {saved && (
          <Banner tone="success" size="sm" title={t(locale, "profileUpdated")}>
            {t(locale, "profileUpdatedBody")}
          </Banner>
        )}

        <div className="profile-save-bar">
          <div className="profile-save-bar-inner">
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? t(locale, "saving") : t(locale, "saveProfile")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                logout();
                router.push("/");
              }}
            >
              {t(locale, "logout")}
            </Button>
          </div>
        </div>
      </form>

        <Panel className="mt-4">
          <h3 className="section-label">{t(locale, "deleteAccount")}</h3>
          <DeleteAccountForm />
          <p className="meta mt-3">
            <Link href="/privacy">{t(locale, "privacy")}</Link>
            {" · "}
            <Link href="/terms">{t(locale, "terms")}</Link>
            {" · "}
            <Link href="/delete-account">{t(locale, "deleteAccount")}</Link>
          </p>
        </Panel>
    </div>
  );
}
