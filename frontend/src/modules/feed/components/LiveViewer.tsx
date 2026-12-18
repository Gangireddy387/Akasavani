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
import { t } from "@/shared/i18n/translations";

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
  localLabel = "You",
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
  const { locale } = useAuth();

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
        localStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "user" } },
          audio: true,
        });
        if (cancelled) {
          localStream.getTracks().forEach((t) => t.stop());
          return;
        }
        upsertTile({
          socketId: "local",
          name: localLabel,
          role: "local",
          stream: localStream,
        });
        stopPub = startLivePublisher(socket, postId, localStream, "guest");
        socket.emit("live:watch", { postId });
      } catch {
        setGuestError("Allow camera & mic to appear on the live with the host.");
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
            name: publisher.name || (publisher.role === "guest" ? "Guest" : "Host"),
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
  }, [active, postId, joinAsGuest, localLabel, retryKey]);

  const hostTile = tiles.find((t) => t.role === "host");
  const guestTiles = tiles.filter((t) => t.role === "guest" || t.role === "local");
  const main = hostTile || tiles.find((t) => t.role !== "local") || null;
  const showFallback = !hostPreview && !main;

  return (
    <div className={`w2-live-viewer ${guestTiles.length ? "has-guests" : ""}`}>
      {hostPreview ? (
        <div className="w2-onair-stage">
          <span className="w2-onair-pulse" aria-hidden />
          <p className="w2-onair-title">● YOU ARE LIVE</p>
          <p className="w2-onair-sub">
            {guestTiles.length
              ? `${guestTiles.length} guest${guestTiles.length > 1 ? "s" : ""} on with you`
              : "Citizens can watch — approve join to appear together"}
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
          className="w2-live-unmute"
          onClick={() => setUnmuted((v) => !v)}
        >
          {unmuted ? t(locale, "mute") : t(locale, "tapForSound")}
        </button>
      )}


      {guestTiles.length > 0 && (
        <div className="w2-live-guests">
          {guestTiles.map((t) => (
            <div key={t.socketId} className="w2-live-guest-tile">
              <RemoteVideo className="w2-live-guest-video" stream={t.stream} muted />
              <span className="w2-live-guest-name">{t.name}</span>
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
          <p className="w2-onair-title">● ON AIR</p>
          <p className="w2-onair-sub">
            {guestError
              ? guestError
              : status === "ended"
                ? "Live ended"
                : status === "failed"
                  ? "Could not connect to live video."
                  : status === "waiting"
                    ? "Waiting for reporter camera… Keep the host ● Live sheet open."
                    : "Connecting to live video…"}
          </p>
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
