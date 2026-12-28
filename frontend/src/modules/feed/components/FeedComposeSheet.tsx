import { X } from "lucide-react";
import { FormEvent, RefObject, useRef } from "react";
import type { LiveSession } from "@/shared/services/api-client";
import { t } from "@/shared/i18n/translations";
import { canScheduleBroadcast } from "@/shared/utils/roles";
import type { Locale, User } from "@/shared/types/models";
import {
  Banner,
  Button,
  ImageUploadField,
  Select,
  TextArea,
  TextField,
} from "@/shared/components/ui";
import type { ComposeMode } from "../utils/feedHelpers";
import { postTypes } from "../utils/feedHelpers";
import { VideoThumbnailPicker } from "./VideoThumbnailPicker";
import { DictateButton } from "@/shared/voice/DictateButton";
import { VoiceRecorder } from "@/shared/voice/VoiceRecorder";

const POST_TYPE_KEYS = {
  news: "typeNews",
  incident: "typeIncident",
  general: "typeGeneral",
  civic: "typeCivic",
} as const;

function sessionStatusLabel(locale: Locale, status: string) {
  if (status === "pending") return t(locale, "pending");
  if (status === "live") return t(locale, "live");
  if (status === "approved") return t(locale, "sessionApproved");
  if (status === "rejected") return t(locale, "sessionRejected");
  if (status === "ended") return t(locale, "sessionEnded");
  if (status === "cancelled") return t(locale, "sessionCancelled");
  return status;
}

type Props = {
  locale: Locale;
  user: User | null;
  placeLine: string;
  composeModes: [ComposeMode, string][];
  mode: ComposeMode;
  onPickMode: (mode: ComposeMode) => void;
  mySessions: LiveSession[];
  onBeginApprovedSession: (session: LiveSession) => void;
  title: string;
  onTitleChange: (value: string) => void;
  body: string;
  onBodyChange: (value: string) => void;
  type: string;
  onTypeChange: (value: string) => void;
  photoUploadReset: number;
  onPhotoUrlsChange: (urls: string[]) => void;
  videoInputRef: RefObject<HTMLInputElement | null>;
  mediaFile: File | null;
  mediaPreview: string;
  onPickVideo: (file: File | null) => void;
  videoPoster: string;
  onVideoPosterChange: (dataUrl: string) => void;
  needsSchedule: boolean;
  activeSessionId: string | null;
  politician: boolean;
  scheduledAt: string;
  onScheduledAtChange: (value: string) => void;
  scheduleStatus: string;
  error: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
  voiceFile: File | null;
  onVoiceChange: (file: File | null) => void;
};

export function FeedComposeSheet({
  locale,
  user,
  placeLine,
  composeModes,
  mode,
  onPickMode,
  mySessions,
  onBeginApprovedSession,
  title,
  onTitleChange,
  body,
  onBodyChange,
  type,
  onTypeChange,
  photoUploadReset,
  onPhotoUrlsChange,
  videoInputRef,
  mediaFile,
  mediaPreview,
  onPickVideo,
  videoPoster,
  onVideoPosterChange,
  needsSchedule,
  activeSessionId,
  politician,
  scheduledAt,
  onScheduledAtChange,
  scheduleStatus,
  error,
  busy,
  onClose,
  onSubmit,
  voiceFile,
  onVoiceChange,
}: Props) {
  const recordInputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="compose-sheet" role="dialog" aria-modal="true">
      <button
        type="button"
        className="compose-backdrop"
        aria-label={t(locale, "close")}
        onClick={onClose}
      />
      <form className="compose-panel glass" onSubmit={onSubmit}>
        <div className="panel-head">
          <div className="min-w-0">
            <h2 className="section-label">{t(locale, "compose")}</h2>
            <p className="meta !mt-1">
              {t(locale, "postsAs")} {user?.name} · {placeLine}
            </p>
          </div>
          <button
            type="button"
            className="nav-back"
            aria-label={t(locale, "close")}
            onClick={onClose}
          >
            <X size={20} strokeWidth={2} aria-hidden />
          </button>
        </div>

        <div className="compose-body">
          <div className="compose-modes" role="tablist" aria-label={t(locale, "postFormat")}>
            {composeModes.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mode === id}
                className={`compose-mode ${mode === id ? "is-active" : ""} ${id === "live" || id === "press_meet" ? "is-live" : ""}`}
                onClick={() => onPickMode(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {canScheduleBroadcast(user) && mySessions.length > 0 && (
            <div className="compose-sessions">
              <p className="meta !mt-0 !mb-1">{t(locale, "yourLiveRequests")}</p>
              <div className="compose-session-list">
                {mySessions.slice(0, 5).map((s) => {
                  const canGo =
                    (s.status === "approved" || s.status === "live") &&
                    +new Date(s.scheduledAt) - Date.now() <= 10 * 60 * 1000 &&
                    +new Date(s.scheduledAt) + 3 * 60 * 60 * 1000 >= Date.now();
                  return (
                    <div key={s.id} className="compose-session-row">
                      <div className="min-w-0">
                        <p className="compose-session-title">
                          {s.kind === "press_meet" ? t(locale, "pressMeet") : t(locale, "live")} · {s.title}
                        </p>
                        <p className="meta !mt-0">
                          {new Date(s.scheduledAt).toLocaleString()} · {sessionStatusLabel(locale, s.status)}
                        </p>
                      </div>
                      {canGo && (
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          onClick={() => onBeginApprovedSession(s)}
                        >
                          {t(locale, "goLive")}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="ui-stack">
            <TextField
              label={t(locale, "headline")}
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder={
                mode === "live"
                  ? t(locale, "headlineLive")
                  : mode === "video"
                    ? t(locale, "headlineVideo")
                    : t(locale, "headlineUpdate")
              }
              required={mode === "update" || mode === "photo"}
            />
            <TextArea
              label={t(locale, "details")}
              value={body}
              onChange={(e) => onBodyChange(e.target.value)}
              rows={4}
              placeholder={
                mode === "live"
                  ? t(locale, "detailsLive")
                  : mode === "video"
                    ? t(locale, "detailsVideo")
                    : t(locale, "detailsUpdate")
              }
              required={(mode === "update" && !voiceFile) || mode === "photo"}
            />
            <DictateButton
              locale={locale}
              onText={(text) => onBodyChange(body.trim() ? `${body.trimEnd()} ${text}` : text)}
            />

            {mode === "update" && (
              <VoiceRecorder locale={locale} file={voiceFile} onChange={onVoiceChange} />
            )}

            {mode === "update" && (
              <Select
                className="min-w-[9rem]"
                label={t(locale, "type")}
                options={postTypes.map((opt) => ({
                  value: opt.value,
                  label: t(locale, POST_TYPE_KEYS[opt.value as keyof typeof POST_TYPE_KEYS]),
                }))}
                value={type}
                onChange={(e) => onTypeChange(e.target.value)}
              />
            )}

            {mode === "photo" && (
              <ImageUploadField
                label={t(locale, "photosUpTo6")}
                maxImages={6}
                resetKey={photoUploadReset}
                onFramedUrlsChange={onPhotoUrlsChange}
                removeLabel={t(locale, "removePhoto")}
              />
            )}

            {mode === "video" && (
              <div className="compose-media">
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="sr-only"
                  onChange={(e) => {
                    onPickVideo(e.target.files?.[0] || null);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={recordInputRef}
                  type="file"
                  accept="video/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => {
                    onPickVideo(e.target.files?.[0] || null);
                    e.target.value = "";
                  }}
                />
                <div className="compose-video-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="tonal"
                    onClick={() => videoInputRef.current?.click()}
                  >
                    {mediaFile ? t(locale, "changeVideo") : t(locale, "chooseVideoFromGallery")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="compose-record-btn"
                    onClick={() => recordInputRef.current?.click()}
                  >
                    {t(locale, "recordVideo")}
                  </Button>
                </div>
                <p className="compose-video-hint">{t(locale, "videoPickHint")}</p>
                {mediaPreview && (
                  <>
                    <video
                      src={mediaPreview}
                      poster={videoPoster || undefined}
                      className="compose-media-preview"
                      controls
                      playsInline
                    />
                    <VideoThumbnailPicker
                      locale={locale}
                      src={mediaPreview}
                      value={videoPoster}
                      onChange={onVideoPosterChange}
                    />
                  </>
                )}
              </div>
            )}

            {(mode === "live" || mode === "press_meet") && needsSchedule && !activeSessionId && (
              <div className="compose-live">
                <TextField
                  type="datetime-local"
                  label={t(locale, "scheduledStart")}
                  value={scheduledAt}
                  onChange={(e) => onScheduledAtChange(e.target.value)}
                  required
                />
                <p className="meta !mt-0">{t(locale, "scheduleAdminHint")}</p>
              </div>
            )}

            {politician && activeSessionId && (
              <p className="meta !mt-0">{t(locale, "approvedSessionReady")}</p>
            )}
          </div>

          {scheduleStatus && (
            <Banner tone="success" size="sm" title={t(locale, "broadcast")}>
              {scheduleStatus}
            </Banner>
          )}
          {error && (
            <Banner tone="danger" size="sm" title={t(locale, "couldNotPublish")}>
              {error}
            </Banner>
          )}
        </div>

        <div className="compose-actions">
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            {t(locale, "cancel")}
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={busy}>
            {busy
              ? t(locale, "working")
              : (mode === "live" || mode === "press_meet") && needsSchedule && !activeSessionId
                ? t(locale, "sendToAdmin")
                : mode === "video"
                  ? t(locale, "publishVideo")
                  : t(locale, "publish")}
          </Button>
        </div>
      </form>
    </div>
  );
}
