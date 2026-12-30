import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { type CallSignalEventDTO, type DeviceSecurityEventDTO, type EncryptedMessageDTO, type GroupEpochDTO, type GroupEventDTO, type GroupMessageDTO, type GroupWelcomeDTO, type MessageReceiptDTO, type PrivacySettingsDTO } from "@narayan-chat/shared";
import { type DeviceTarget } from "../modules/groups/groups.service.js";
export interface SocketAuthData {
    userId: string;
    deviceDocId: string;
    deviceId: string;
    sessionId: string;
}
export interface SocketServerOptions {
    messageRateLimit?: {
        maxEvents: number;
        windowMs: number;
    };
    typingRateLimit?: {
        maxEvents: number;
        windowMs: number;
    };
    receiptRateLimit?: {
        maxEvents: number;
        windowMs: number;
    };
    callRateLimit?: {
        maxEvents: number;
        windowMs: number;
    };
    enableRedisAdapter?: boolean;
    redisUrl?: string;
}
export declare function initSocketServer(httpServer: HttpServer, options?: SocketServerOptions): Promise<Server>;
export declare function emitNewMessage(participantIds: string[], message: EncryptedMessageDTO): void;
export declare function emitReceiptUpdate(senderId: string, receipt: MessageReceiptDTO): void;
export declare function emitGroupMessage(targets: DeviceTarget[], message: GroupMessageDTO): void;
export declare function emitGroupCommit(targets: DeviceTarget[], epoch: GroupEpochDTO): void;
export declare function emitGroupWelcome(welcome: GroupWelcomeDTO): void;
export declare function emitGroupEvent(targets: DeviceTarget[], event: GroupEventDTO): void;
export declare function emitCallEventToDevices(targets: DeviceTarget[], event: string, payload: CallSignalEventDTO): void;
export declare function emitPrivacySettingsUpdated(userId: string, settings: PrivacySettingsDTO): void;
export declare function emitSecurityEventToUser(userId: string, event: DeviceSecurityEventDTO): void;
export declare function emitSignalSessionReset(peerUserIds: string[], payload: {
    userId: string;
    revokedDeviceId: string;
    reason: string;
    occurredAt: string;
}): void;
export declare function disconnectDeviceSockets(userId: string, deviceId: string): void;
export declare function closeSocketServer(): Promise<void>;
export declare function getSocketServer(): Server | null;
//# sourceMappingURL=index.d.ts.map