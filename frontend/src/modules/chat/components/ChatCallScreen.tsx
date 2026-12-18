import { RefObject } from "react";
import { IconCallEnd } from "@/shared/components/NavIcons";

type Props = {
  callPeer: { userId: string; name: string; isCaller: boolean };
  callStatus: string;
  localVideoRef: RefObject<HTMLVideoElement | null>;
  remoteVideoRef: RefObject<HTMLVideoElement | null>;
  onEndCall: () => void;
};

export function ChatCallScreen({
  callPeer,
  callStatus,
  localVideoRef,
  remoteVideoRef,
  onEndCall,
}: Props) {
  return (
    <div
      className="chat-call-screen is-active"
      role="dialog"
      aria-modal="true"
      aria-label="Video call"
    >
      <div className="chat-call-screen-inner is-active-inner">
        <p className="chat-call-screen-label">{callStatus || "Connecting…"}</p>
        <h2 className="chat-call-screen-name">{callPeer.name}</h2>
        <div className="chat-call-videos">
          <video ref={remoteVideoRef} className="chat-call-remote" playsInline autoPlay />
          <video
            ref={localVideoRef}
            className="chat-call-local"
            playsInline
            autoPlay
            muted
          />
        </div>
        <div className="chat-call-actions">
          <button
            type="button"
            className="chat-call-fab is-decline"
            onClick={onEndCall}
            aria-label="End call"
          >
            <IconCallEnd size={28} />
            <span>End</span>
          </button>
        </div>
      </div>
    </div>
  );
}