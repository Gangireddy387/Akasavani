import { RefObject } from "react";
import type { LiveJoinRequest } from "@/shared/services/api-client";
import { Banner, Button, TextField } from "@/shared/components/ui";
import { HostGuestTile } from "./HostGuestTile";

export type LivePhase = "idle" | "preview" | "onair" | "ending" | "review";

type GuestTile = { socketId: string; name: string; stream: MediaStream };

type Props = {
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

  return (
    <div className="compose-sheet live-sheet" role="dialog" aria-modal="true" aria-label="Go live">
      <button
        type="button"
        className="compose-backdrop"
        aria-label="Close"
        onClick={() => {
          if (locked) return;
          onClose();
        }}
      />
      <div className="compose-panel glass live-sheet-panel">
        <div className="panel-head">
          <h2 className="section-label">
            {livePhase === "review" ? "Share live clip?" : "● Go live"}
          </h2>
          <button
            type="button"
            className="nav-back"
            onClick={() => {
              if (locked) return;
              onClose();
            }}
            disabled={locked}
          >
            ✕
          </button>
        </div>
        <p className="meta !mt-0">
          {livePhase === "onair"
            ? `On the feed now · ${placeLine || "your district"}`
            : livePhase === "ending"
              ? "Ending live for viewers…"
              : livePhase === "review"
                ? "Live has ended. Share the clip on Local feed, or discard it."
                : `Goes to Local feed for ${placeLine || "your district"} as soon as you go live.`}
        </p>

        <div className="compose-live mt-3">
          {(livePhase === "preview" ||
            livePhase === "onair" ||
            livePhase === "idle" ||
            livePhase === "ending") && (
            <div className="compose-live-stage">
              <video
                ref={liveVideoRef}
                className="compose-media-preview live-sheet-video is-mirror"
                muted
                playsInline
                autoPlay
              />
              {livePhase === "idle" && (
                <div className="live-sheet-idle-overlay">
                  <p className="meta !text-white">Starting camera…</p>
                </div>
              )}
              {(livePhase === "onair" || livePhase === "ending") && (
                <span className="compose-live-badge">
                  ● LIVE {String(Math.floor(liveSeconds / 60)).padStart(2, "0")}:
                  {String(liveSeconds % 60).padStart(2, "0")}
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
            <div className="compose-live-stage">
              {clipPreview ? (
                <video
                  className="compose-media-preview live-sheet-video"
                  src={clipPreview}
                  controls
                  playsInline
                />
              ) : (
                <div className="live-sheet-idle-overlay">
                  <p className="meta !text-white">No clip was recorded.</p>
                </div>
              )}
            </div>
          )}

          {(livePhase === "preview" || livePhase === "idle" || livePhase === "review") && (
            <TextField
              size="sm"
              label="Headline (optional)"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="What’s happening live?"
            />
          )}

          <div className="action-row">
            {livePhase === "idle" && (
              <Button type="button" size="sm" variant="tonal" onClick={onStartPreview}>
                Open camera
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
                {busy ? "Going live…" : "Go live on feed"}
              </Button>
            )}
            {livePhase === "onair" && (
              <Button type="button" size="sm" variant="tonal" onClick={onEndLive}>
                End live
              </Button>
            )}
            {livePhase === "ending" && (
              <Button type="button" size="sm" variant="primary" disabled>
                Ending…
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
                  {busy ? "Sharing…" : "Share on feed"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={onDiscardClip}
                >
                  Discard
                </Button>
              </>
            )}
          </div>

          {livePhase === "onair" && (
            <div className="live-join-panel">
              <p className="meta !mt-2 !mb-0">
                Join requests
                {joinRequests.filter((r) => r.status === "pending").length
                  ? ` · ${joinRequests.filter((r) => r.status === "pending").length} pending`
                  : ""}
              </p>
              {joinRequests.filter((r) => r.status === "pending").length === 0 ? (
                <p className="meta !mt-1">No one has asked to join yet.</p>
              ) : (
                <div className="live-join-list">
                  {joinRequests
                    .filter((r) => r.status === "pending")
                    .map((r) => (
                      <div key={r.id} className="live-join-row">
                        <p className="live-join-name">{r.requesterName || "Viewer"}</p>
                        <div className="action-row">
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            onClick={() => onReviewJoin(r.id, "approved")}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => onReviewJoin(r.id, "rejected")}
                          >
                            Decline
                          </Button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
              {joinRequests.some((r) => r.status === "approved") && (
                <p className="meta !mt-2">
                  Joined ·{" "}
                  {joinRequests
                    .filter((r) => r.status === "approved")
                    .map((r) => r.requesterName || "Guest")
                    .join(", ")}
                </p>
              )}
            </div>
          )}
        </div>

        {error && (
          <Banner tone="danger" size="sm" className="mt-3" title="Live">
            {error}
          </Banner>
        )}
      </div>
    </div>
  );
}