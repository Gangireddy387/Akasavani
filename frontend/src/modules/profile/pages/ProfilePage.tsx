"use client";

import "@/styles/07-chat.css";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/AuthProvider";
import { useAppearance } from "@/shared/providers/AppearanceProvider";
import { api } from "@/shared/services/api-client";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import Link from "next/link";
import { detectLocality, type DeviceLocation } from "@/shared/utils/geolocation";
import { canManageReporters, canPublishFeed, roleLabel } from "@/shared/utils/roles";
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
  type FeedContentPrefs,
} from "@/shared/feed/preferences";
import {
  ABOUT_PRESETS,
  CHAT_THEMES,
  normalizeChatTheme,
  type ChatThemeId,
} from "@/shared/chat/themes";
import {
  RINGTONES,
  normalizeRingtone,
  playRingtoneOnce,
  type RingtoneId,
} from "@/shared/chat/ringtones";

type LocStatus = "idle" | "detecting" | "ok" | "denied" | "manual";
type FeedScope = "district" | "mandal" | "all";

const FEED_SCOPE_KEY = "akasavani_feed_scope";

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
      }, 1200);
    } catch {
      setError("Could not play ringtone preview");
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
      setError("Choose a photo (PNG, JPEG, or WebP)");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("Photo too large (max ~8MB)");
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
      setStatus("Photo updated — Save profile to keep it");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload photo");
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
      setError("Could not read GPS. Allow location, or edit locality manually.");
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
      setError("Name, state, and district are required.");
      return;
    }
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await updateProfile({
        name: form.name.trim(),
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
      setError(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setBusy(false);
    }
  }

  if (!user) return null;

  const locLine =
    locStatus === "detecting"
      ? "Reading GPS…"
      : locStatus === "ok"
        ? `Updated from GPS · ${locInfo?.label || form.district}`
        : locStatus === "manual"
          ? "Locality edited manually"
          : locStatus === "denied"
            ? "GPS unavailable · edit fields below"
            : "Use Detect to refresh locality from GPS";

  return (
    <div className="page-stack profile-page">
      <PageHeader
        title={t(locale, "profile")}
        subtitle="Name, About, chat theme, locality, and language — available for every role"
        actions={
          <Button type="submit" form="profile-settings-form" size="sm" disabled={busy}>
            {busy ? "Saving…" : "Save profile"}
          </Button>
        }
      />

      <form id="profile-settings-form" onSubmit={onSave} className="page-stack profile-settings-form">
        <Panel>
          <div className="flex flex-wrap items-center gap-4">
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
                {photoBusy ? "Uploading…" : "Upload photo"}
              </Button>
              <p className="meta !mt-0 text-center">Preview &amp; resize before upload</p>
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[length:var(--fs-lg)] font-bold text-[var(--text)]">
                {form.name || user.name}
              </h2>
              <p className="meta !mt-1">
                {user.email || user.phone} · {roleLabel(user.role)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {user.verified ? (
                  <Chip tone="success">Verified</Chip>
                ) : (user.trustScore ?? 0) >= 40 ? (
                  <Chip tone="tertiary">Rising · {user.trustScore ?? 0}</Chip>
                ) : null}
                <Chip tone="primary">{form.language.toUpperCase()}</Chip>
                <Chip tone={canPublishFeed(user) ? "success" : "tertiary"}>
                  {canPublishFeed(user) ? "Can post" : "Read feed"}
                </Chip>
              </div>
              {(user.role === "reporter" ||
                user.role === "politician" ||
                (user.trustScore ?? 0) > 0) && (
                <div className="trust-meter mt-3" title="Trust score from posts, likes, and reports">
                  <div className="trust-meter-head">
                    <span>Trust score</span>
                    <strong>{user.trustScore ?? 0}/100</strong>
                  </div>
                  <div className="trust-meter-track" aria-hidden>
                    <span
                      className="trust-meter-fill"
                      style={{ width: `${Math.min(100, Math.max(0, user.trustScore ?? 0))}%` }}
                    />
                  </div>
                  <p className="meta !mt-1">
                    Verified badge unlocks at 70 · reports lower the score
                  </p>
                </div>
              )}
              {canManageReporters(user) && (
                <Link href="/app/admin" className="feed-fast mt-3 inline-flex">
                  Manage reporters →
                </Link>
              )}
              <p className="meta mt-2">
                Choose a photo, adjust crop/zoom, then Save profile.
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
              label="Full name"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              required
              autoComplete="name"
            />
            <TextField
              size="sm"
              label="Email"
              value={user.email}
              disabled
              hint="Email is your login ID"
            />
            <TextField
              size="sm"
              label="Phone"
              value={user.phone || "—"}
              disabled
              hint="Optional contact number"
            />
            <TextField
              size="sm"
              label="UPI ID (for tips)"
              value={form.upiVpa}
              onChange={(e) => set("upiVpa", e.target.value)}
              placeholder="name@upi"
              hint="Reporters/politicians can receive UPI tips from readers"
            />
            <TextField
              size="sm"
              label="UPI display name"
              value={form.upiName}
              onChange={(e) => set("upiName", e.target.value)}
              placeholder="Payee name on UPI"
            />
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">About</h2>
          </div>
          <p className="meta !mt-0">
            Like WhatsApp status — others see this under your name in Messages.
          </p>
          <TextArea
            className="mt-3"
            size="sm"
            label="Your about"
            value={form.bio}
            onChange={(e) => set("bio", e.target.value)}
            maxLength={140}
            rows={2}
            placeholder="Hey there! I am using Akasavani."
            hint={`${form.bio.length}/140`}
          />
          <div className="about-presets mt-3" role="group" aria-label="About presets">
            {ABOUT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`about-preset ${form.bio === preset ? "is-active" : ""}`}
                onClick={() => set("bio", preset)}
              >
                {preset}
              </button>
            ))}
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">Chat privacy</h2>
          </div>
          <p className="meta !mt-0">
            Control who you see and who can message you — location-based, not everyone.
          </p>

          <h3 className="section-label mt-4">People list area</h3>
          <p className="meta !mt-0">Only show people from this area in Messages.</p>
          <div className="chat-privacy-row mt-2" role="radiogroup" aria-label="People list area">
            {(
              [
                ["village", form.village || "My village"],
                ["mandal", form.mandal || "My mandal"],
                ["district", form.district || "My district"],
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

          <h3 className="section-label mt-4">Who can message me</h3>
          <div className="chat-privacy-row mt-2" role="radiogroup" aria-label="Who can message me">
            {(
              [
                ["everyone", "Anyone in my area"],
                ["contacts", "Only existing chats"],
                ["nobody", "Nobody new"],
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
              label="Read receipts (blue ✓✓)"
              checked={form.chatReadReceipts}
              onChange={(e) => set("chatReadReceipts", e.target.checked)}
            />
            <Checkbox
              label="Show my About in chats"
              checked={form.chatShowAbout}
              onChange={(e) => set("chatShowAbout", e.target.checked)}
            />
            <Checkbox
              label="Show my profile photo in chats"
              checked={form.chatShowPhoto}
              onChange={(e) => set("chatShowPhoto", e.target.checked)}
            />
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">Chat theme</h2>
          </div>
          <p className="meta !mt-0">
            Wallpaper and bubble colors for your Messages — works for every role.
          </p>
          <div className="chat-theme-grid mt-3" role="radiogroup" aria-label="Chat theme">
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
                <strong>{theme.label}</strong>
                <em>{theme.hint}</em>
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
            <h2 className="section-label">Call ringtone</h2>
          </div>
          <p className="meta !mt-0">
            Choose the sound for incoming video calls — including Nokia-style keypad tones.
            Tap a tone to preview, then save.
          </p>
          <div className="ringtone-grid mt-3" role="radiogroup" aria-label="Call ringtone">
            {RINGTONES.map((tone) => (
              <button
                key={tone.id}
                type="button"
                role="radio"
                aria-checked={form.chatRingtone === tone.id}
                className={`ringtone-card ${
                  form.chatRingtone === tone.id ? "is-active" : ""
                } ${previewingTone === tone.id ? "is-playing" : ""}`}
                onClick={() => {
                  set("chatRingtone", tone.id);
                  previewRingtone(tone.id);
                }}
              >
                <span className="ringtone-card-icon" aria-hidden>
                  {tone.id.startsWith("nokia") ? "📱" : "🔔"}
                </span>
                <span className="ringtone-card-text">
                  <strong>{tone.label}</strong>
                  <em>{tone.hint}</em>
                </span>
                <span className="ringtone-card-play">
                  {previewingTone === tone.id ? "Playing…" : "Preview"}
                </span>
              </button>
            ))}
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">Locality</h2>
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
              {locStatus === "detecting" ? "Detecting…" : "Detect from GPS"}
            </Button>
          </div>

          <div className="field-grid cols-2 mt-3">
            <TextField
              size="sm"
              label="State"
              value={form.state}
              onChange={(e) => set("state", e.target.value)}
              required
            />
            <TextField
              size="sm"
              label="District"
              value={form.district}
              onChange={(e) => set("district", e.target.value)}
              required
            />
            <TextField
              size="sm"
              label="Mandal"
              value={form.mandal}
              onChange={(e) => set("mandal", e.target.value)}
            />
            <TextField
              size="sm"
              label="Village"
              value={form.village}
              onChange={(e) => set("village", e.target.value)}
            />
          </div>

          {user.lastLocationLabel && (
            <Banner tone="info" className="mt-4" title="Last login location">
              {user.lastLocationLabel}
              {user.lastLoginAt ? ` · ${new Date(user.lastLoginAt).toLocaleString()}` : ""}
            </Banner>
          )}

          <p className="meta mt-3">Joined circles: {user.joinedCircleIds.length}</p>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">Language</h2>
          </div>
          <p className="meta !mt-0">
            Choose once here — the app stays in this language until you change it.
          </p>
          <div className="lang-choice-row mt-3" role="radiogroup" aria-label="App language">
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
          <p className="meta mt-2">Save profile to keep this language on your account.</p>
        </Panel>

        <Panel>
          <AppearancePicker />
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">Sample data tour</h2>
          </div>
          <p className="meta !mt-0">
            Try Feed, Jobs, Events, Civic, Alerts, and Classifieds with private sample content.
            Only you can see it. Remove it when you are ready for real neighbourhood posts.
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
                    setStatus("Sample data removed.");
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : "Could not remove sample data",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Remove sample data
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
                    setStatus("Sample data loaded — only visible to you.");
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : "Could not load sample data",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Load sample data
              </Button>
            )}
          </div>
        </Panel>

        <Panel>
          <div className="panel-head">
            <h2 className="section-label">Feed settings</h2>
          </div>
          <p className="meta !mt-0">
            Choose which area the news flip shows. Saved here — not on the feed screen.
          </p>
          <div className="feed-settings-scope mt-3" role="group" aria-label="Feed area">
            {(
              [
                ["district", form.district || user.location.district || "District"],
                ["mandal", form.mandal || user.location.mandal || "Mandal"],
                ["all", "All areas"],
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
            Current feed:{" "}
            {feedScope === "all"
              ? "All areas"
              : feedScope === "mandal"
                ? form.mandal || user.location.mandal || "Mandal"
                : form.district || user.location.district || "District"}
          </p>

          <h3 className="section-label mt-5">What to show in Feed</h3>
          <p className="meta !mt-0">
            Pick which cards appear in your flip feed. Jobs only show after admin approval.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {FEED_CONTENT_OPTIONS.map((opt) => (
              <Checkbox
                key={opt.key}
                label={opt.label}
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
          <Banner tone="danger" size="sm" title="Could not save">
            {error}
          </Banner>
        )}
        {status && (
          <Banner tone="success" size="sm" title={t(locale, "notifications")}>
            {status}
          </Banner>
        )}
        {saved && (
          <Banner tone="success" size="sm" title="Profile updated">
            Your details are saved across the app.
          </Banner>
        )}

        <div className="profile-save-bar">
          <div className="profile-save-bar-inner">
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Saving…" : "Save profile"}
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
    </div>
  );
}
