import { X } from "lucide-react";
import { RefObject } from "react";
import type { LiveJoinRequest } from "@/shared/services/api-client";
import { Banner, Button, TextField } from "@/shared/components/ui";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { HostGuestTile } from "./HostGuestTile";

export type LivePhase = "idle" | "preview" | "onair" | "ending" | "review";

type GuestTile = { socketId: string; name: string; stream: MediaStream };

type Props = {
  locale: Locale;
  placeLine: string;
  livePhase: LivePhase;
  liveSeconds: number;
  title: string;
  onTitleChange: (value: string) => void;
  busy: boolean;
  error: string;
  clipPreview: string;
  joinRequests: LiveJoinRequest[];
  guestTiles: GuestTile[];
  liveVideoRef: RefObject<HTMLVideoElement | null>;
  onClose: () => void;
  onStartPreview: () => void;
  onGoLive: () => void;
  onEndLive: () => void;
  onShareClip: () => void;
  onDiscardClip: () => void;
  onReviewJoin: (requestId: string, status: "approved" | "rejected") => void;
  clipFile: File | null;
};

export function FeedLiveSheet({
  locale,
  placeLine,
  livePhase,
  liveSeconds,
  title,
  onTitleChange,
  busy,
  error,
  clipPreview,
  joinRequests,
  guestTiles,
  liveVideoRef,
  onClose,
  onStartPreview,
  onGoLive,
  onEndLive,
  onShareClip,
  onDiscardClip,
  onReviewJoin,
  clipFile,
}: Props) {
  const locked =
    livePhase === "onair" || livePhase === "ending" || livePhase === "review";
  const pendingCount = joinRequests.filter((r) => r.status === "pending").length;
  const place = placeLine || t(locale, "yourDistrict");

  return (
    <div className="compose-sheet live-sheet" role="dialog" aria-modal="true" aria-label={t(locale, "goLive")}>
      <button
        type="button"
        className="compose-backdrop"
        aria-label={t(locale, "close")}
        onClick={() => {
          if (locked) return;
          onClose();
        }}
      />
      <div className="compose-panel glass live-sheet-panel">
        <div className="panel-head live-sheet-head">
          <div>
            <p className="live-sheet-kicker">
              {livePhase === "onair" || livePhase === "ending"
                ? t(locale, "liveNow")
                : livePhase === "review"
                  ? t(locale, "shareLiveClip")
                  : t(locale, "goLive")}
            </p>
            <h2 className="section-label">
              {livePhase === "review" ? t(locale, "shareLiveClip") : t(locale, "goLiveTitle")}
            </h2>
          </div>
          <button
            type="button"
            className="nav-back"
            onClick={() => {
              if (locked) return;
              onClose();
            }}
            disabled={locked}
            aria-label={t(locale, "close")}
          >
            <X size={20} strokeWidth={2} aria-hidden />
          </button>
        </div>
        <p className="meta live-sheet-place !mt-0">
          {livePhase === "onair"
            ? tf(locale, "onFeedNow", { place })
            : livePhase === "ending"
              ? t(locale, "endingLiveViewers")
              : livePhase === "review"
                ? t(locale, "liveEndedShare")
                : tf(locale, "goesToFeed", { place })}
        </p>

        <div className="compose-live live-sheet-body mt-3">
          {(livePhase === "preview" ||
            livePhase === "onair" ||
            livePhase === "idle" ||
            livePhase === "ending") && (
            <div className={`compose-live-stage live-sheet-stage ${livePhase === "onair" || livePhase === "ending" ? "is-onair" : ""}`}>
              <video
                ref={liveVideoRef}
                className="compose-media-preview live-sheet-video is-mirror"
                muted
                playsInline
                autoPlay
              />
              {livePhase === "idle" && (
                <div className="live-sheet-idle-overlay">
                  <p className="meta !text-white">{t(locale, "startingCamera")}</p>
                </div>
              )}
              {(livePhase === "onair" || livePhase === "ending") && (
                <span className="compose-live-badge">
                  <span className="w2-live-dot" aria-hidden />
                  {t(locale, "liveOnAir")}
                  <strong>
                    {String(Math.floor(liveSeconds / 60)).padStart(2, "0")}:
                    {String(liveSeconds % 60).padStart(2, "0")}
                  </strong>
                </span>
              )}
              {livePhase === "onair" && guestTiles.length > 0 && (
                <div className="w2-live-guests is-sheet">
                  {guestTiles.map((g) => (
                    <HostGuestTile key={g.socketId} name={g.name} stream={g.stream} />
                  ))}
                </div>
              )}
            </div>
          )}

          {livePhase === "review" && (
            <div className="compose-live-stage live-sheet-stage">
              {clipPreview ? (
                <video
                  className="compose-media-preview live-sheet-video"
                  src={clipPreview}
                  controls
                  playsInline
                  preload="metadata"
                />
              ) : (
                <div className="live-sheet-idle-overlay">
                  <p className="meta !text-white">{t(locale, "noClipRecorded")}</p>
                </div>
              )}
            </div>
          )}

          {(livePhase === "preview" || livePhase === "idle" || livePhase === "review") && (
            <TextField
              size="sm"
              label={t(locale, "headlineOptional")}
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder={t(locale, "headlineLive")}
            />
          )}

          <div className="action-row">
            {livePhase === "idle" && (
              <Button type="button" size="sm" variant="tonal" onClick={onStartPreview}>
                {t(locale, "openCamera")}
              </Button>
            )}
            {livePhase === "preview" && (
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={busy}
                onClick={onGoLive}
              >
                {busy ? t(locale, "goingLive") : t(locale, "goLiveOnFeed")}
              </Button>
            )}
            {livePhase === "onair" && (
              <Button type="button" size="sm" variant="tonal" onClick={onEndLive}>
                {t(locale, "endLive")}
              </Button>
            )}
            {livePhase === "ending" && (
              <Button type="button" size="sm" variant="primary" disabled>
                {t(locale, "ending")}
              </Button>
            )}
            {livePhase === "review" && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={busy || !clipFile}
                  onClick={onShareClip}
                >
                  {busy ? t(locale, "sharing") : t(locale, "shareOnFeed")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={onDiscardClip}
                >
                  {t(locale, "discard")}
                </Button>
              </>
            )}
          </div>

          {livePhase === "onair" && (
            <div className="live-join-panel">
              <p className="meta !mt-2 !mb-0">
                {t(locale, "joinRequests")}
                {pendingCount ? ` · ${tf(locale, "pendingCount", { n: pendingCount })}` : ""}
              </p>
              {pendingCount === 0 ? (
                <p className="meta !mt-1">{t(locale, "noJoinRequests")}</p>
              ) : (
                <div className="live-join-list">
                  {joinRequests
                    .filter((r) => r.status === "pending")
                    .map((r) => (
                      <div key={r.id} className="live-join-row">
                        <p className="live-join-name">{r.requesterName || t(locale, "viewer")}</p>
                        <div className="action-row">
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            onClick={() => onReviewJoin(r.id, "approved")}
                          >
                            {t(locale, "approve")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => onReviewJoin(r.id, "rejected")}
                          >
                            {t(locale, "decline")}
                          </Button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
              {joinRequests.some((r) => r.status === "approved") && (
                <p className="meta !mt-2">
                  {tf(locale, "joinedNames", {
                    names: joinRequests
                      .filter((r) => r.status === "approved")
                      .map((r) => r.requesterName || t(locale, "guest"))
                      .join(", "),
                  })}
                </p>
              )}
            </div>
          )}
        </div>

        {error && (
          <Banner tone="danger" size="sm" className="live-sheet-error mt-3" title={t(locale, "live")}>
            {error}
          </Banner>
        )}
      </div>
    </div>
  );
}
