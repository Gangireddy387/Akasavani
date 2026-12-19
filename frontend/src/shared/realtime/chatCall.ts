import type { Socket } from "socket.io-client";
import { ensureIceConfiguration } from "./iceConfig";

export type ChatCallHandlers = {
  onRemoteStream: (stream: MediaStream) => void;
  onEnded: (reason?: string) => void;
};

export type ChatCallSignal = {
  action?: string;
  fromUserId?: string;
  signal?: { type?: string; sdp?: string; candidate?: RTCIceCandidateInit };
};

/** Simple 1:1 WebRTC call over chat:call socket events */
export function startChatCall(opts: {
  socket: Socket;
  localStream: MediaStream;
  peerUserId: string;
  conversationId?: string;
  fromName: string;
  isCaller: boolean;
  /** Signals that arrived while caller was waiting on camera */
  bufferedSignals?: ChatCallSignal[];
  handlers: ChatCallHandlers;
}) {
  const {
    socket,
    localStream,
    peerUserId,
    conversationId,
    fromName,
    isCaller,
    bufferedSignals = [],
    handlers,
  } = opts;
  let pc: RTCPeerConnection | null = null;
  const pendingIce: RTCIceCandidateInit[] = [];
  const pendingSignals: ChatCallSignal[] = [];
  let remoteReady = false;
  let closed = false;
  let makingOffer = false;

  function emit(action: string, signal?: unknown) {
    socket.emit("chat:call", {
      action,
      toUserId: peerUserId,
      fromName,
      conversationId,
      signal,
    });
  }

  async function flushIce() {
    if (!pc || !remoteReady) return;
    while (pendingIce.length) {
      const c = pendingIce.shift();
      if (!c) continue;
      try {
        await pc.addIceCandidate(c);
      } catch {
        /* ignore */
      }
    }
  }

  async function setupPeer() {
    const ice = await ensureIceConfiguration();
    if (closed) return;
    pc = new RTCPeerConnection(ice);
    for (const track of localStream.getTracks()) {
      pc.addTrack(track, localStream);
    }
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      if (stream) handlers.onRemoteStream(stream);
    };
    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      emit("ice", { candidate: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (!pc) return;
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        finish("Connection closed", true);
      }
    };
    const queued = pendingSignals.splice(0);
    for (const payload of queued) {
      await onSignal(payload);
    }
  }

  async function createAndSendOffer() {
    if (!pc || makingOffer || closed) return;
    makingOffer = true;
    try {
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      });
      await pc.setLocalDescription(offer);
      emit("offer", { type: "offer", sdp: offer.sdp });
    } finally {
      makingOffer = false;
    }
  }

  async function onSignal(payload: ChatCallSignal) {
    if (closed) return;
    if (!pc) {
      pendingSignals.push(payload);
      return;
    }
    if (String(payload.fromUserId) !== peerUserId) return;
    const action = String(payload.action || "");
    const signal = payload.signal;

    if (action === "reject" || action === "end" || action === "cancel") {
      finish(
        action === "reject"
          ? "Call declined"
          : action === "cancel"
            ? "Call cancelled"
            : "Call ended",
        false,
      );
      return;
    }

    if (action === "accept" && isCaller) {
      await createAndSendOffer();
      return;
    }

    if (action === "offer" && signal?.sdp) {
      await pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
      remoteReady = true;
      await flushIce();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      emit("answer", { type: "answer", sdp: answer.sdp });
      return;
    }

    if (action === "answer" && signal?.sdp) {
      await pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
      remoteReady = true;
      await flushIce();
      return;
    }

    if (action === "ice" && signal?.candidate) {
      pendingIce.push(signal.candidate);
      await flushIce();
    }
  }

  socket.on("chat:call", onSignal);

  void setupPeer().then(() => {
    if (closed) return;
    // Replay accept/ice/etc that arrived while getUserMedia was pending
    for (const buffered of bufferedSignals) {
      void onSignal(buffered);
    }
    // Caller already sent "invite"; callee answers with accept (+ retry once).
    if (!isCaller) {
      emit("accept");
      window.setTimeout(() => {
        if (!closed) emit("accept");
      }, 700);
    }
  });

  let ending = false;
  function finish(reason?: string, notifyPeer = true) {
    if (closed || ending) return;
    ending = true;
    closed = true;
    if (notifyPeer) {
      try {
        emit("end");
      } catch {
        /* ignore */
      }
    }
    socket.off("chat:call", onSignal);
    try {
      pc?.close();
    } catch {
      /* ignore */
    }
    pc = null;
    handlers.onEnded(reason);
  }

  return {
    hangup: () => finish("Call ended", true),
  };
}
