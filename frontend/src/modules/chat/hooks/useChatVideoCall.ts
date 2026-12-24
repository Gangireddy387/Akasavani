import { useEffect, useRef, useState } from "react";
import { getRealtime } from "@/shared/realtime/socket";
import { startChatCall, type ChatCallSignal } from "@/shared/realtime/chatCall";
import {
  takePendingCallAccept,
  type IncomingChatCall,
} from "@/shared/providers/ChatCallProvider";
import { t } from "@/shared/i18n/translations";
import { getCameraStream } from "@/shared/utils/camera";
import type { Locale } from "@/shared/types/models";

type AuthUser = { id: string; name: string };

export function useChatVideoCall(params: {
  user: AuthUser | null | undefined;
  token: string | null;
  activeId: string | null;
  clearIncoming: () => void;
  setError: (msg: string) => void;
  setActiveId: (id: string) => void;
  locale: Locale;
}) {
  const { user, token, activeId, clearIncoming, setError, setActiveId, locale } = params;

  const [callPeer, setCallPeer] = useState<{
    userId: string;
    name: string;
    isCaller: boolean;
  } | null>(null);
  const [callStatus, setCallStatus] = useState("");
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const callApiRef = useRef<{ hangup: () => void } | null>(null);
  const callPeerIdRef = useRef<string | null>(null);
  const [mediaTick, setMediaTick] = useState(0);

  function endCallLocal(reason?: string) {
    const api = callApiRef.current;
    const peerId = callPeerIdRef.current;
    callApiRef.current = null;
    callPeerIdRef.current = null;
    if (api) {
      try {
        api.hangup();
      } catch {
        /* ignore */
      }
    } else if (peerId) {
      const socket = getRealtime();
      socket?.emit("chat:call", {
        action: "cancel",
        toUserId: peerId,
        fromName: user?.name || "User",
        conversationId: activeId || undefined,
      });
    }
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setCallPeer(null);
    setMediaTick(0);
    setCallStatus(reason || "");
    window.setTimeout(() => setCallStatus(""), 2500);
  }

  async function beginCall(
    peer: { userId: string; name: string; conversationId?: string },
    isCaller: boolean,
  ) {
    const socket = getRealtime();
    if (!socket || !user || callApiRef.current) return;
    if (!socket.connected) {
      setError(t(locale, "youreOfflineCall"));
      return;
    }
    setError("");
    clearIncoming();

    const conversationId = peer.conversationId || activeId || undefined;
    callPeerIdRef.current = peer.userId;

    const bufferedSignals: ChatCallSignal[] = [];
    function bufferSignal(payload: ChatCallSignal) {
      if (String(payload.fromUserId || "") !== peer.userId) return;
      bufferedSignals.push(payload);
    }
    if (isCaller) {
      socket.on("chat:call", bufferSignal);
      socket.emit("chat:call", {
        action: "invite",
        toUserId: peer.userId,
        fromName: user.name,
        conversationId,
      });
      setCallPeer({ userId: peer.userId, name: peer.name, isCaller });
      setCallStatus(t(locale, "calling"));
    }

    try {
      const stream = await getCameraStream({ facingMode: "user", audio: true });
      localStreamRef.current = stream;
      setMediaTick((n) => n + 1);
      if (!isCaller) {
        setCallPeer({ userId: peer.userId, name: peer.name, isCaller });
        setCallStatus(t(locale, "connecting"));
      }
      if (peer.conversationId) setActiveId(peer.conversationId);
      if (isCaller) socket.off("chat:call", bufferSignal);
      callApiRef.current = startChatCall({
        socket,
        localStream: stream,
        peerUserId: peer.userId,
        conversationId,
        fromName: user.name,
        isCaller,
        bufferedSignals: isCaller ? bufferedSignals : [],
        handlers: {
          onRemoteStream: (remote) => {
            remoteStreamRef.current = remote;
            setMediaTick((n) => n + 1);
            setCallStatus(t(locale, "onCall"));
          },
          onEnded: (reason) => {
            callApiRef.current = null;
            endCallLocal(reason);
          },
        },
      });
    } catch {
      if (isCaller) socket.off("chat:call", bufferSignal);
      if (isCaller) {
        socket.emit("chat:call", {
          action: "cancel",
          toUserId: peer.userId,
          fromName: user.name,
          conversationId,
        });
      }
      setError(t(locale, "allowCameraMic"));
      endCallLocal();
    }
  }

  useEffect(() => {
    if (!callPeer) return;
    const localEl = localVideoRef.current;
    const localStream = localStreamRef.current;
    if (localEl && localStream) {
      if (localEl.srcObject !== localStream) localEl.srcObject = localStream;
      localEl.muted = true;
      localEl.playsInline = true;
      void localEl.play().catch(() => undefined);
    }
    const remoteEl = remoteVideoRef.current;
    const remoteStream = remoteStreamRef.current;
    if (remoteEl && remoteStream) {
      if (remoteEl.srcObject !== remoteStream) remoteEl.srcObject = remoteStream;
      remoteEl.playsInline = true;
      void remoteEl.play().catch(() => undefined);
    }
  }, [callPeer, mediaTick]);

  useEffect(() => {
    function startFromIncoming(call: IncomingChatCall) {
      void beginCall(
        {
          userId: call.fromUserId,
          name: call.fromName,
          conversationId: call.conversationId,
        },
        false,
      );
    }

    const pending = takePendingCallAccept();
    if (pending) startFromIncoming(pending);

    function onAcceptEvent(e: Event) {
      const detail = (e as CustomEvent<IncomingChatCall>).detail;
      if (detail?.fromUserId) startFromIncoming(detail);
    }
    window.addEventListener("akasavani-call-accept", onAcceptEvent);
    return () => window.removeEventListener("akasavani-call-accept", onAcceptEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.id]);

  return {
    callPeer,
    callStatus,
    localVideoRef,
    remoteVideoRef,
    beginCall,
    endCallLocal,
  };
}