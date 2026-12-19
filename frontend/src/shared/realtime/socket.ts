import { io, type Socket } from "socket.io-client";

function socketBaseUrl() {
  const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
  return api.replace(/\/api\/?$/, "");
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
    transports: ["websocket", "polling"],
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
