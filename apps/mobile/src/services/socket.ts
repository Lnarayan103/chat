import { io, type Socket } from "socket.io-client";

export function createMobileSocket(serverUrl: string, accessToken: string): Socket {
  const normalized = serverUrl.replace(/\/+$/, "");
  return io(normalized, {
    auth: { token: accessToken },
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000
  });
}
