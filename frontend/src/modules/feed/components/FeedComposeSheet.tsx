import { FormEvent, RefObject } from "react";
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
}: Props) {
  return (
    <div className="compose-sheet" role="dialog" aria-modal="true">
      <button
        type="button"
        className="compose-backdrop"
        aria-label="Close"
        onClick={onClose}
      />
      <form className="compose-panel glass" onSubmit={onSubmit}>
        <div className="panel-head">
          <div className="min-w-0">
            <h2 className="section-label">{t(locale, "compose")}</h2>
            <p className="meta !mt-1">
              Posts as {user?.name} · tagged to {placeLine}
            </p>
          </div>
          <button
            type="button"
            className="nav-back"
            aria-label="Close"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="compose-body">
          <div className="compose-modes" role="tablist" aria-label="Post format">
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
              <p className="meta !mt-0 !mb-1">Your Live &amp; Press meet requests</p>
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
                          {s.kind === "press_meet" ? "Press meet" : "Live"} · {s.title}
                        </p>
                        <p className="meta !mt-0">
                          {new Date(s.scheduledAt).toLocaleString()} · {s.status}
                        </p>
                      </div>
                      {canGo && (
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          onClick={() => onBeginApprovedSession(s)}
                        >
                          Go live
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
              label="Headline"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder={
                mode === "live"
                  ? "What’s happening live?"
                  : mode === "video"
                    ? "Video headline"
                    : "What is the update?"
              }
              required={mode === "update" || mode === "photo"}
            />
            <TextArea
              label="Details"
              value={body}
              onChange={(e) => onBodyChange(e.target.value)}
              rows={4}
              placeholder={
                mode === "live"
                  ? "Short context for viewers"
                  : mode === "video"
                    ? "What does this video show?"
                    : "What happened nearby?"
              }
              required={mode === "update" || mode === "photo"}
            />

            {mode === "update" && (
              <Select
                className="min-w-[9rem]"
                label="Type"
                options={postTypes}
                value={type}
                onChange={(e) => onTypeChange(e.target.value)}
              />
            )}

            {mode === "photo" && (
              <ImageUploadField
                label="Photos (up to 6)"
                maxImages={6}
                resetKey={photoUploadReset}
                onFramedUrlsChange={onPhotoUrlsChange}
                removeLabel="Remove photo"
              />
            )}

            {mode === "video" && (
              <div className="compose-media">
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => onPickVideo(e.target.files?.[0] || null)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="tonal"
                  onClick={() => videoInputRef.current?.click()}
                >
                  {mediaFile ? "Change video" : "Add or record video"}
                </Button>
                {mediaPreview && (
                  <video
                    src={mediaPreview}
                    className="compose-media-preview"
                    controls
                    playsInline
                  />
                )}
              </div>
            )}

            {(mode === "live" || mode === "press_meet") && needsSchedule && !activeSessionId && (
              <div className="compose-live">
                <TextField
                  type="datetime-local"
                  label="Scheduled start (min. +5 minutes)"
                  value={scheduledAt}
                  onChange={(e) => onScheduledAtChange(e.target.value)}
                  required
                />
                <p className="meta !mt-0">
                  Request goes to admin first. After approval, use <strong>Go live</strong> near
                  the scheduled time.
                </p>
              </div>
            )}

            {politician && activeSessionId && (
              <p className="meta !mt-0">
                Approved session ready — use <strong>● Live</strong> on the feed to record and
                publish.
              </p>
            )}
          </div>

          {scheduleStatus && (
            <Banner tone="success" size="sm" title="Broadcast">
              {scheduleStatus}
            </Banner>
          )}
          {error && (
            <Banner tone="danger" size="sm" title="Could not publish">
              {error}
            </Banner>
          )}
        </div>

        <div className="compose-actions">
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={busy}>
            {busy
              ? "Working…"
              : (mode === "live" || mode === "press_meet") && needsSchedule && !activeSessionId
                ? "Send request to admin"
                : mode === "video"
                  ? "Publish video"
                  : "Publish"}
          </Button>
        </div>
      </form>
    </div>
  );
}