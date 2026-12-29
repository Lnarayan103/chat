import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { env } from "../config/env.js";
import { verifyAccessToken } from "../utils/crypto.js";
import { DeviceModel } from "../modules/devices/device.model.js";
import { SessionModel } from "../modules/auth/session.model.js";
import { UserModel } from "../modules/users/user.model.js";

export interface SocketAuthData {
  userId: string;
  deviceDocId: string;
  deviceId: string;
  sessionId: string;
}

let ioInstance: Server | null = null;

function extractHandshakeToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.trim().replace(/^Bearer\s+/i, "");
  }

  const header = socket.handshake.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice("Bearer ".length).trim();
  }

  return null;
}

export function initSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.allowedOrigins,
      methods: ["GET", "POST"]
    }
  });

  io.use(async (socket, next) => {
    try {
      const token = extractHandshakeToken(socket);
      if (!token) {
        next(new Error("UNAUTHORIZED: Missing access token"));
        return;
      }

      const payload = verifyAccessToken(token);

      const [user, device, session] = await Promise.all([
        UserModel.findById(payload.sub).select("_id status").lean(),
        DeviceModel.findOne({ _id: payload.did, userId: payload.sub }).select("_id revoked").lean(),
        SessionModel.findOne({ _id: payload.sid, userId: payload.sub, revokedAt: null })
          .select("_id expiresAt")
          .lean()
      ]);

      if (!user || user.status !== "active") {
        next(new Error("UNAUTHORIZED: Account unavailable"));
        return;
      }

      if (!device || device.revoked) {
        next(new Error("DEVICE_REVOKED: Device has been revoked"));
        return;
      }

      if (!session || session.expiresAt.getTime() <= Date.now()) {
        next(new Error("SESSION_REVOKED: Session expired or revoked"));
        return;
      }

      const authData: SocketAuthData = {
        userId: payload.sub,
        deviceDocId: payload.did,
        deviceId: payload.deviceId,
        sessionId: payload.sid
      };

      socket.data.auth = authData;
      next();
    } catch {
      next(new Error("UNAUTHORIZED: Invalid access token"));
    }
  });

  io.on("connection", (socket) => {
    const auth = socket.data.auth as SocketAuthData;
    void socket.join(`user:${auth.userId}`);
    void socket.join(`device:${auth.userId}:${auth.deviceId}`);

    socket.on("disconnect", () => {
      // Presence broadcasts and Redis adapter scaling will be wired in Phase 05.
    });
  });

  ioInstance = io;
  return io;
}

export function disconnectDeviceSockets(userId: string, deviceId: string): void {
  if (!ioInstance) {
    return;
  }
  ioInstance.in(`device:${userId}:${deviceId}`).disconnectSockets(true);
}

export function getSocketServer(): Server | null {
  return ioInstance;
}
