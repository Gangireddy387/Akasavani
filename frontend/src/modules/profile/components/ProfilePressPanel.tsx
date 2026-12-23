"use client";

import { useEffect, useRef, useState } from "react";
import { Banner, Button, Panel } from "@/shared/components/ui";
import {
  EMPTY_PRESS,
  ID_PHOTO_TYPES,
  PressFields,
  idPhotoProblem,
  pressPayload,
} from "@/shared/components/PressFields";
import { t } from "@/shared/i18n/translations";
import { useAuth } from "@/shared/providers/AuthProvider";
import { api } from "@/shared/services/api-client";
import type { PressDetails } from "@/shared/types/models";

export function ProfilePressPanel({ token }: { token: string | null }) {
  const { locale } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState(EMPTY_PRESS);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    // Load once: a token refresh must not overwrite what the person is typing
    if (!token || ready) return;
    let cancelled = false;
    api
      .myPress(token)
      .then(({ press }) => {
        if (cancelled) return;
        if (press) {
          setForm({
            organisation: press.organisation,
            designation: press.designation,
            pressId: press.pressId,
            coverageArea: press.coverageArea,
            experienceYears: press.experienceYears == null ? "" : String(press.experienceYears),
          });
          setHasPhoto(press.hasIdPhoto);
        }
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setError(t(locale, "pressLoadFailed"));
      });
    return () => {
      cancelled = true;
    };
  }, [token, ready, locale]);

  async function run(action: () => Promise<{ press: PressDetails | null }>) {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const { press } = await action();
      setHasPhoto(Boolean(press?.hasIdPhoto));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "pressSaveFailed"));
    } finally {
      setBusy(false);
    }
  }

  function pickPhoto(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file || !token) return;
    const problem = idPhotoProblem(file, locale);
    if (problem) {
      setError(problem);
      return;
    }
    void run(() => api.uploadPressIdPhoto(token, file));
  }

  return (
    <Panel id="press">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "pressDetails")}</h2>
      </div>
      <p className="meta !mt-0 mb-3">{t(locale, "pressDetailsHint")}</p>

      <PressFields
        locale={locale}
        value={form}
        onChange={(next) => {
          setForm(next);
          setSaved(false);
        }}
      />

      <div className="press-photo-row">
        <div className="min-w-0">
          <strong>{t(locale, "pressIdPhoto")}</strong>
          <p className="meta !mt-0">
            {hasPhoto ? t(locale, "pressPhotoAdded") : t(locale, "pressPhotoHint")}
          </p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept={ID_PHOTO_TYPES}
          className="chat-visually-hidden"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => pickPhoto(e.target.files?.[0])}
        />
        <div className="press-photo-actions">
          <Button
            type="button"
            size="sm"
            variant="tonal"
            disabled={busy || !ready}
            onClick={() => fileRef.current?.click()}
          >
            {t(locale, hasPhoto ? "pressPhotoReplace" : "pressPhotoAdd")}
          </Button>
          {hasPhoto && token ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void run(() => api.deletePressIdPhoto(token))}
            >
              {t(locale, "pressPhotoRemove")}
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <Banner tone="danger" size="sm" className="mt-3">
          {error}
        </Banner>
      ) : null}
      {saved ? (
        <Banner tone="success" size="sm" className="mt-3">
          {t(locale, "pressSaved")}
        </Banner>
      ) : null}

      <Button
        type="button"
        size="sm"
        className="mt-3"
        disabled={busy || !ready || !token}
        onClick={() => token && void run(() => api.savePress(token, pressPayload(form)))}
      >
        {busy ? t(locale, "saving") : t(locale, "pressSave")}
      </Button>
    </Panel>
  );
}
