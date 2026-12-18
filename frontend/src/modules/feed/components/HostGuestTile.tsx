import { useEffect, useRef } from "react";

export function HostGuestTile({ name, stream }: { name: string; stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.muted = true;
    void el.play().catch(() => undefined);
  }, [stream]);
  return (
    <div className="w2-live-guest-tile">
      <video ref={ref} className="w2-live-guest-video" playsInline autoPlay muted />
      <span className="w2-live-guest-name">{name}</span>
    </div>
  );
}