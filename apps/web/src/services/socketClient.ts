import { io, type Socket } from "socket.io-client";
import type { SocketAck } from "@narayan-chat/shared";

export function createChatSocket(accessToken: string): Socket {
  // Connects to same origin so Vite dev proxy (/socket.io -> 127.0.0.1:5000) and Nginx both work seamlessly
  const baseUrl = window.location.origin;
  return io(baseUrl, {
    auth: { token: accessToken },
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000
  });
}

export function emitSocketAck<T>(socket: Socket, event: string, payload: unknown): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (ack: SocketAck<T>) => resolve(ack));
  });
}
