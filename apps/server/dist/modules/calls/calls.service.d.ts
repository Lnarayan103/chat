import { type CallEndReason, type CallHistoryQueryInput, type CallRecordDTO, type CreateCallInput, type PaginatedCallHistoryResponse } from "@narayan-chat/shared";
import { type CallDocument } from "./call.model.js";
export interface CallTargetDevice {
    userId: string;
    deviceId: string;
}
export interface CallTimeoutCallback {
    (event: {
        call: CallRecordDTO;
        targets: CallTargetDevice[];
    }): void;
}
export declare function setCallTimeoutCallback(cb: CallTimeoutCallback | null): void;
export declare function clearAllCallTimers(): void;
export declare function createCall(callerId: string, callerDeviceId: string, input: CreateCallInput): Promise<{
    call: CallRecordDTO;
    duplicate: boolean;
    busy: boolean;
    calleeDeviceTargets: CallTargetDevice[];
}>;
export declare function getCallById(callId: string, userId: string): Promise<CallRecordDTO>;
export declare function markCallRinging(callId: string, userId: string, deviceId: string): Promise<{
    call: CallRecordDTO;
    callerTarget: CallTargetDevice;
}>;
export declare function acceptCall(callId: string, userId: string, deviceId: string, dtlsFingerprint?: string): Promise<{
    call: CallRecordDTO;
    callerTarget: CallTargetDevice;
    otherCalleeTargets: CallTargetDevice[];
}>;
export declare function rejectCall(callId: string, userId: string, deviceId: string, reason?: "rejected" | "busy"): Promise<{
    call: CallRecordDTO;
    targets: CallTargetDevice[];
}>;
export declare function cancelCall(callId: string, userId: string, deviceId: string): Promise<{
    call: CallRecordDTO;
    targets: CallTargetDevice[];
}>;
export declare function endCall(callId: string, userId: string, deviceId: string, reason?: CallEndReason): Promise<{
    call: CallRecordDTO;
    targets: CallTargetDevice[];
}>;
export declare function handleCallTimeout(callId: string): Promise<CallRecordDTO | null>;
/**
 * Authorizes an active peer signaling relay (`call:offer`, `call:answer`, `call:ice`).
 * Strictly verifies exact caller/callee `(userId, deviceId)` pair once accepted.
 */
export declare function authorizeSignalingRelay(callId: string, senderUserId: string, senderDeviceId: string): Promise<{
    call: CallDocument;
    peerTargets: CallTargetDevice[];
}>;
/**
 * Terminates any active (`accepted`) or caller-owned (`ringing`) calls bound to a revoked device.
 * Called directly during DELETE /api/v1/users/me/devices/:id so peers hang up immediately.
 */
export declare function terminateCallsForRevokedDevice(userId: string, deviceId: string): Promise<Array<{
    call: CallRecordDTO;
    targets: CallTargetDevice[];
}>>;
export declare function listCallHistory(userId: string, query: CallHistoryQueryInput): Promise<PaginatedCallHistoryResponse>;
//# sourceMappingURL=calls.service.d.ts.map