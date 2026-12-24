"use client";

import { useEffect, useRef, useState } from "react";
import { getRealtime } from "@/shared/realtime/socket";
import {
  startLivePublisher,
  startLiveRoom,
  type LivePublisherInfo,
} from "@/shared/realtime/liveWebRtc";
import { Button } from "@/shared/components/ui";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf } from "@/shared/i18n/translations";
import { ensureIceConfiguration, isTurnConfigured } from "@/shared/realtime/iceConfig";
import { getCameraStream } from "@/shared/utils/camera";

type Tile = {
  socketId: string;
  name: string;
  role: "host" | "guest" | "local";
  stream: MediaStream;
};

export function LiveViewer({
  postId,
  active,
  joinAsGuest = false,
  hostPreview = false,
  localLabel,
}: {
  postId: string;
  active: boolean;
  joinAsGuest?: boolean;
  /** Host’s own feed card — show ON AIR + guest tiles */
  hostPreview?: boolean;
  localLabel?: string;
}) {
  const [status, setStatus] = useState<"connecting" | "live" | "waiting" | "ended" | "failed">(
    "connecting",
  );
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [guestError, setGuestError] = useState("");
  const [unmuted, setUnmuted] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const { locale, token } = useAuth();
  const resolvedLocalLabel = localLabel ?? t(locale, "you");
  const [turnMissing, setTurnMissing] = useState(false);

  useEffect(() => {
    if (!active || !token) return;
    void ensureIceConfiguration(token).then(() => {
      setTurnMissing(!isTurnConfigured());
    });
  }, [active, token]);

  useEffect(() => {
    if (!active) return;
    let stopRoom: (() => void) | undefined;
    let stopPub: (() => void) | undefined;
    let localStream: MediaStream | null = null;
    let cancelled = false;
    let tries = 0;

    setStatus("connecting");
    setGuestError("");
    setTiles([]);

    function upsertTile(tile: Tile) {
      setTiles((prev) => {
        const rest = prev.filter((t) => t.socketId !== tile.socketId);
        return [...rest, tile];
      });
    }

    function removeTile(socketId: string) {
      setTiles((prev) => prev.filter((t) => t.socketId !== socketId));
    }

    async function startGuest(socket: NonNullable<ReturnType<typeof getRealtime>>) {
      try {
        localStream = await getCameraStream({ facingMode: "user", audio: true });
        if (cancelled) {
          localStream.getTracks().forEach((t) => t.stop());
          return;
        }
        upsertTile({
          socketId: "local",
          name: resolvedLocalLabel,
          role: "local",
          stream: localStream,
        });
        stopPub = startLivePublisher(socket, postId, localStream, "guest");
        socket.emit("live:watch", { postId });
      } catch {
        setGuestError(t(locale, "allowCameraMicLive"));
      }
    }

    function attachRoom() {
      if (cancelled) return;
      const socket = getRealtime();
      if (!socket?.connected) {
        setStatus("waiting");
        tries += 1;
        if (tries < 40) {
          window.setTimeout(attachRoom, 500);
        } else {
          setStatus("failed");
        }
        return;
      }

      setStatus("connecting");
      stopRoom = startLiveRoom(socket, postId, {
        onStatus: setStatus,
        onStream: (publisher: LivePublisherInfo, stream: MediaStream) => {
          upsertTile({
            socketId: publisher.socketId,
            name: publisher.name || (publisher.role === "guest" ? t(locale, "guest") : t(locale, "host")),
            role: publisher.role,
            stream,
          });
        },
        onGone: (socketId) => removeTile(socketId),
      });

      if (joinAsGuest) {
        void startGuest(socket);
      }
    }

    attachRoom();
    return () => {
      cancelled = true;
      stopRoom?.();
      stopPub?.();
      localStream?.getTracks().forEach((t) => t.stop());
    };
  }, [active, postId, joinAsGuest, localLabel, resolvedLocalLabel, retryKey, locale]);

  const hostTile = tiles.find((tile) => tile.role === "host");
  const guestTiles = tiles.filter((tile) => tile.role === "guest" || tile.role === "local");
  const main = hostTile || tiles.find((tile) => tile.role !== "local") || null;
  const showFallback = !hostPreview && !main;

  return (
    <div className={`w2-live-viewer ${guestTiles.length ? "has-guests" : ""}`}>
      {hostPreview ? (
        <div className="w2-onair-stage">
          <span className="w2-onair-pulse" aria-hidden />
          <p className="w2-onair-title">{t(locale, "youAreLive")}</p>
          <p className="w2-onair-sub">
            {guestTiles.length
              ? tf(locale, "guestsOnWithYou", { n: guestTiles.length })
              : t(locale, "citizensCanWatch")}
          </p>
        </div>
      ) : main ? (
        <RemoteVideo
          className="w2-cover-video w2-live-video is-playing"
          stream={main.stream}
          muted={!unmuted}
        />
      ) : (
        <video className="w2-cover-video w2-live-video" playsInline autoPlay muted />
      )}

      {main && !hostPreview && (
        <button
          type="button"
          className={`w2-live-unmute ${unmuted ? "is-on" : ""}`}
          onClick={() => setUnmuted((v) => !v)}
          aria-pressed={unmuted}
        >
          <span className="w2-live-unmute-icon" aria-hidden>
            {unmuted ? (
              <svg viewBox="0 0 24 24">
                <path d="M4 9v6h3.2L12 19V5L7.2 9H4z" />
                <path d="M16 8.2a5 5 0 0 1 0 7.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24">
                <path d="M4 9v6h3.2L12 19V5L7.2 9H4z" />
                <path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            )}
          </span>
          {unmuted ? t(locale, "mute") : t(locale, "tapForSound")}
        </button>
      )}


      {guestTiles.length > 0 && (
        <div className="w2-live-guests">
          {guestTiles.map((tile) => (
            <div key={tile.socketId} className="w2-live-guest-tile">
              <RemoteVideo className="w2-live-guest-video" stream={tile.stream} muted />
              <span className="w2-live-guest-name">{tile.name}</span>
            </div>
          ))}
        </div>
      )}

      {guestError && !showFallback && (
        <p className="w2-live-guest-error">{guestError}</p>
      )}

      {showFallback && (
        <div className="w2-onair-stage w2-live-viewer-fallback">
          <span className="w2-onair-pulse" aria-hidden />
          <p className="w2-onair-title">{t(locale, "onAir")}</p>
          <p className="w2-onair-sub">
            {guestError
              ? guestError
              : status === "ended"
                ? t(locale, "liveEnded")
                : status === "failed"
                  ? t(locale, "couldNotConnectLive")
                  : status === "waiting"
                    ? t(locale, "waitingReporterCamera")
                    : t(locale, "connectingLive")}
          </p>
          {turnMissing && status !== "ended" && (
            <p className="w2-onair-sub">
              {t(locale, "turnMissingLive")}
            </p>
          )}
          {(status === "failed" || status === "waiting") && (
            <Button
              type="button"
              size="sm"
              variant="tonal"
              className="mt-2"
              onClick={() => setRetryKey((n) => n + 1)}
            >
              {t(locale, "retry")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function RemoteVideo({
  stream,
  className,
  muted = true,
}: {
  stream: MediaStream;
  className?: string;
  muted?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.muted = muted;
    void el.play().catch(() => undefined);
  }, [stream, muted]);
  return <video ref={ref} className={className} playsInline autoPlay muted={muted} />;
}
