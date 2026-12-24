import { io, type Socket } from "socket.io-client";
import { apiOrigin } from "@/shared/utils/apiBase";

function socketBaseUrl() {
  return apiOrigin();
}

function socketTransports(): ("polling" | "websocket")[] {
  if (typeof window !== "undefined" && window.location.protocol === "https:") {
    const host = window.location.hostname;
    const local =
      host === "localhost" ||
      host === "127.0.0.1" ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
    if (local) return ["polling"];
  }
  return ["websocket", "polling"];
}

let socket: Socket | null = null;

export function connectRealtime(token: string) {
  const prevToken =
    socket && typeof socket.auth === "object" && socket.auth && "token" in socket.auth
      ? String((socket.auth as { token?: string }).token || "")
      : "";

  if (socket && prevToken === token) {
    if (!socket.connected) socket.connect();
    return socket;
  }

  if (socket) {
    socket.disconnect();
    socket = null;
  }

  socket = io(socketBaseUrl(), {
    path: "/socket.io",
    transports: socketTransports(),
    autoConnect: true,
    auth: { token },
  });

  return socket;
}

export function disconnectRealtime() {
  if (!socket) return;
  socket.disconnect();
  socket = null;
}

export function getRealtime() {
  return socket;
}
