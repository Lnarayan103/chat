import { type AccountDeletionStatusDTO, type AccountExportDTO, type DeleteAccountInput, type DeviceSecurityEventDTO, type ExportAccountInput, type LinkedDeviceSecurityDTO, type SecurityDashboardDTO } from "@narayan-chat/shared";
export declare function listLinkedDevicesSecurity(userId: string, currentDeviceId: string): Promise<LinkedDeviceSecurityDTO[]>;
/**
 * Unified remote logout & device revocation workflow:
 * 1. Marks device revoked (idempotent)
 * 2. Revokes all active sessions for that device
 * 3. Revokes Signal identity/prekeys & emits signal:session:reset to peers
 * 4. Marks MLS group device leaves revoked & notifies group admins (TreeKEM removal commit follows)
 * 5. Terminates any active WebRTC calls bound to that device (`device_revoked`)
 * 6. Logs minimized security & privacy audit events
 * 7. Disconnects active Socket.IO connections immediately
 */
export declare function revokeDeviceComplete(userId: string, actorDeviceId: string, targetIdOrDeviceId: string): Promise<{
    deviceId: string;
    revokedSessionsCount: number;
    mlsGroupsAffected: number;
    callsTerminated: number;
}>;
export declare function listSecurityEvents(userId: string, options: {
    cursor?: string;
    limit: number;
}): Promise<{
    events: DeviceSecurityEventDTO[];
    nextCursor: string | null;
    hasMore: boolean;
}>;
export declare function getSecurityDashboard(userId: string): Promise<SecurityDashboardDTO>;
/**
 * Exports user account data while strictly guaranteeing zero leakage of private keys,
 * passwordHash, refresh tokens, or plaintext messages (server only possesses ciphertext).
 */
export declare function exportAccountData(userId: string, actorDeviceId: string, input: ExportAccountInput): Promise<AccountExportDTO>;
/**
 * Executes secure account deletion:
 * - Verifies password AND confirmUsername
 * - Immediately performs logical deletion & anonymization of account profile/credentials
 * - Revokes all sessions, devices, Signal identity/prekeys, MLS key packages & active group leaves
 * - Terminates all active WebRTC calls
 * - Deletes live encrypted media objects from S3/RustFS (best-effort) & marks attachments deleted
 * - Disconnects all active sockets immediately
 * - Records backup retention expiry (`purgeAfter = now + BACKUP_RETENTION_DAYS`)
 */
export declare function deleteAccount(userId: string, actorDeviceId: string, input: DeleteAccountInput): Promise<AccountDeletionStatusDTO>;
//# sourceMappingURL=security.service.d.ts.map