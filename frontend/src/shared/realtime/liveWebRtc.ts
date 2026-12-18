import type { Socket } from "socket.io-client";
import { getIceConfiguration } from "./iceConfig";

export type LivePublisherInfo = {
  socketId: string;
  userId: string;
  name: string;
  role: "host" | "guest";
};

type SignalPayload = {
  postId: string;
  from: string;
  signal: { type: string; sdp?: string; candidate?: RTCIceCandidateInit };
};

async function flushIce(pc: RTCPeerConnection, queue: RTCIceCandidateInit[]) {
  while (queue.length) {
    const c = queue.shift();
    if (!c) continue;
    try {
      await pc.addIceCandidate(c);
    } catch {
      /* ignore */
    }
  }
}

/** Host or approved guest: publish camera to each viewer/peer */
export function startLivePublisher(
  socket: Socket,
  postId: string,
  stream: MediaStream,
  role: "host" | "guest" = "host",
) {
  const peers = new Map<
    string,
    { pc: RTCPeerConnection; ice: RTCIceCandidateInit[]; ready: boolean }
  >();

  function cleanupPeer(viewerId: string) {
    const entry = peers.get(viewerId);
    if (!entry) return;
    peers.delete(viewerId);
    try {
      entry.pc.close();
    } catch {
      /* ignore */
    }
  }

  async function attachViewer(viewerId: string) {
    if (viewerId === socket.id) return;
    cleanupPeer(viewerId);
    const pc = new RTCPeerConnection(getIceConfiguration());
    const ice: RTCIceCandidateInit[] = [];
    peers.set(viewerId, { pc, ice, ready: false });

    for (const track of stream.getTracks()) {
      if (track.readyState === "ended") continue;
      pc.addTrack(track, stream);
    }

    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      socket.emit("live:signal", {
        postId,
        to: viewerId,
        signal: { type: "ice", candidate: e.candidate.toJSON() },
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        cleanupPeer(viewerId);
      }
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit("live:signal", {
        postId,
        to: viewerId,
        signal: { type: "offer", sdp: offer.sdp },
      });
    } catch {
      cleanupPeer(viewerId);
    }
  }

  function onViewer(payload: { postId?: string; viewerId?: string }) {
    if (payload?.postId !== postId || !payload.viewerId) return;
    void attachViewer(payload.viewerId);
  }

  function onViewerLeft(payload: { postId?: string; viewerId?: string }) {
    if (payload?.postId !== postId || !payload.viewerId) return;
    cleanupPeer(payload.viewerId);
  }

  async function onSignal(payload: SignalPayload) {
    if (payload?.postId !== postId) return;
    const entry = peers.get(payload.from);
    if (!entry) return;
    const { pc, ice } = entry;

    if (payload.signal.type === "answer" && payload.signal.sdp) {
      try {
        if (!pc.currentRemoteDescription) {
          await pc.setRemoteDescription({ type: "answer", sdp: payload.signal.sdp });
          entry.ready = true;
          await flushIce(pc, ice);
        }
      } catch {
        /* ignore */
      }
    } else if (payload.signal.type === "ice" && payload.signal.candidate) {
      if (!entry.ready || !pc.currentRemoteDescription) {
        ice.push(payload.signal.candidate);
      } else {
        try {
          await pc.addIceCandidate(payload.signal.candidate);
        } catch {
          /* ignore */
        }
      }
    }
  }

  function announce() {
    socket.emit(role === "guest" ? "live:guest" : "live:host", { postId });
  }

  socket.on("live:viewer", onViewer);
  socket.on("live:viewer-left", onViewerLeft);
  socket.on("live:signal", onSignal);
  socket.on("connect", announce);
  announce();
  const ping = window.setInterval(announce, 8000);

  return () => {
    window.clearInterval(ping);
    socket.off("live:viewer", onViewer);
    socket.off("live:viewer-left", onViewerLeft);
    socket.off("live:signal", onSignal);
    socket.off("connect", announce);
    for (const id of [...peers.keys()]) cleanupPeer(id);
  };
}

/** @deprecated alias */
export const startLiveHost = (
  socket: Socket,
  postId: string,
  stream: MediaStream,
) => startLivePublisher(socket, postId, stream, "host");

type RemoteHandlers = {
  onStream: (publisher: LivePublisherInfo, stream: MediaStream) => void;
  onGone: (socketId: string) => void;
  onStatus?: (status: "connecting" | "live" | "waiting" | "ended") => void;
};

/** Watch all publishers in a live room (host + guests) */
export function startLiveRoom(socket: Socket, postId: string, handlers: RemoteHandlers) {
  const peers = new Map<
    string,
    {
      pc: RTCPeerConnection;
      ice: RTCIceCandidateInit[];
      ready: boolean;
      info: LivePublisherInfo;
      gotTrack: boolean;
    }
  >();

  function cleanupPeer(id: string) {
    const entry = peers.get(id);
    if (!entry) return;
    peers.delete(id);
    try {
      entry.pc.close();
    } catch {
      /* ignore */
    }
    handlers.onGone(id);
  }

  function ensurePc(info: LivePublisherInfo) {
    const existing = peers.get(info.socketId);
    if (existing) return existing.pc;

    const pc = new RTCPeerConnection(getIceConfiguration());
    const ice: RTCIceCandidateInit[] = [];
    const entry = { pc, ice, ready: false, info, gotTrack: false };
    peers.set(info.socketId, entry);

    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      entry.gotTrack = true;
      handlers.onStream(info, stream);
      handlers.onStatus?.("live");
    };

    pc.onicecandidate = (ev) => {
      if (!ev.candidate) return;
      socket.emit("live:signal", {
        postId,
        to: info.socketId,
        signal: { type: "ice", candidate: ev.candidate.toJSON() },
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        if (!entry.gotTrack) handlers.onStatus?.("waiting");
      }
    };

    return pc;
  }

  async function onSignal(payload: SignalPayload) {
    if (payload?.postId !== postId) return;
    let entry = peers.get(payload.from);

    if (payload.signal.type === "offer" && payload.signal.sdp) {
      try {
        if (!entry) {
          ensurePc({
            socketId: payload.from,
            userId: "",
            name: "Live",
            role: "host",
          });
          entry = peers.get(payload.from);
        }
        if (!entry) return;
        await entry.pc.setRemoteDescription({ type: "offer", sdp: payload.signal.sdp });
        entry.ready = true;
        await flushIce(entry.pc, entry.ice);
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        socket.emit("live:signal", {
          postId,
          to: payload.from,
          signal: { type: "answer", sdp: answer.sdp },
        });
      } catch {
        /* ignore */
      }
      return;
    }

    if (!entry) return;
    if (payload.signal.type === "ice" && payload.signal.candidate) {
      if (!entry.ready || !entry.pc.currentRemoteDescription) {
        entry.ice.push(payload.signal.candidate);
      } else {
        try {
          await entry.pc.addIceCandidate(payload.signal.candidate);
        } catch {
          /* ignore */
        }
      }
    }
  }

  function rememberPublishers(list: LivePublisherInfo[]) {
    for (const p of list) {
      if (p.socketId === socket.id) continue;
      ensurePc(p);
    }
  }

  function onPublishers(payload: { postId?: string; publishers?: LivePublisherInfo[] }) {
    if (payload?.postId !== postId || !payload.publishers?.length) {
      handlers.onStatus?.("waiting");
      return;
    }
    handlers.onStatus?.("connecting");
    rememberPublishers(payload.publishers);
  }

  function onPublisherJoined(payload: {
    postId?: string;
    publisher?: LivePublisherInfo;
  }) {
    if (payload?.postId !== postId || !payload.publisher) return;
    if (payload.publisher.socketId === socket.id) return;
    ensurePc(payload.publisher);
    requestWatch();
  }

  function onPublisherLeft(payload: { postId?: string; socketId?: string }) {
    if (payload?.postId !== postId || !payload.socketId) return;
    cleanupPeer(payload.socketId);
  }

  function onWaiting(payload: { postId?: string }) {
    if (payload?.postId !== postId) return;
    handlers.onStatus?.("waiting");
  }

  function onHostReady(payload: { postId?: string }) {
    if (payload?.postId !== postId) return;
    handlers.onStatus?.("connecting");
    requestWatch();
  }

  function onHostGone(payload: { postId?: string }) {
    if (payload?.postId !== postId) return;
    for (const id of [...peers.keys()]) cleanupPeer(id);
    handlers.onStatus?.("ended");
  }

  function requestWatch() {
    socket.emit("live:watch", { postId });
  }

  handlers.onStatus?.("connecting");
  socket.on("live:signal", onSignal);
  socket.on("live:publishers", onPublishers);
  socket.on("live:publisher-joined", onPublisherJoined);
  socket.on("live:publisher-left", onPublisherLeft);
  socket.on("live:waiting", onWaiting);
  socket.on("live:host-ready", onHostReady);
  socket.on("live:host-gone", onHostGone);
  if (socket.connected) requestWatch();
  else socket.once("connect", requestWatch);

  const retry = window.setInterval(() => {
    requestWatch();
  }, 4000);

  return () => {
    window.clearInterval(retry);
    socket.off("live:signal", onSignal);
    socket.off("live:publishers", onPublishers);
    socket.off("live:publisher-joined", onPublisherJoined);
    socket.off("live:publisher-left", onPublisherLeft);
    socket.off("live:waiting", onWaiting);
    socket.off("live:host-ready", onHostReady);
    socket.off("live:host-gone", onHostGone);
    socket.emit("live:unwatch", { postId });
    for (const id of [...peers.keys()]) cleanupPeer(id);
  };
}

/** @deprecated — use startLiveRoom */
export function startLiveViewer(
  socket: Socket,
  postId: string,
  videoEl: HTMLVideoElement,
  onStatus?: (status: "connecting" | "live" | "waiting" | "ended") => void,
) {
  return startLiveRoom(socket, postId, {
    onStatus,
    onStream: (_pub, stream) => {
      videoEl.srcObject = stream;
      videoEl.muted = true;
      void videoEl.play().catch(() => undefined);
    },
    onGone: () => {
      videoEl.srcObject = null;
    },
  });
}
