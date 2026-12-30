import type { BlockedUserDTO, DeviceSecurityEventDTO, DeviceSecurityEventType, PrivacySettingsDTO, ReportReason, UpdatePrivacySettingsInput, UserReportDTO } from "@narayan-chat/shared";
export declare function recordSecurityEvent(params: {
    userId: string;
    eventType: DeviceSecurityEventType;
    deviceId?: string | null;
    actorUserId?: string | null;
    actorDeviceId?: string | null;
    metadata?: Record<string, string | number | boolean | null | undefined>;
}): Promise<DeviceSecurityEventDTO>;
export declare function recordPrivacyAuditLog(params: {
    userId: string;
    action: string;
    targetId?: string | null;
    outcome?: "success" | "denied";
    metadata?: Record<string, string | number | boolean | null | undefined>;
}): Promise<void>;
export declare function getOrCreatePrivacySettings(userId: string): Promise<PrivacySettingsDTO>;
export declare function updatePrivacySettings(userId: string, actorDeviceId: string, input: UpdatePrivacySettingsInput): Promise<PrivacySettingsDTO>;
export declare function isBlockedEitherWay(userA: string, userB: string): Promise<boolean>;
export declare function getUsersWhoBlocked(userId: string): Promise<Set<string>>;
export declare function blockUser(blockerId: string, blockerDeviceId: string, targetUserId: string, reason?: string): Promise<BlockedUserDTO>;
export declare function unblockUser(blockerId: string, blockerDeviceId: string, targetUserId: string): Promise<void>;
export declare function listBlockedUsers(blockerId: string): Promise<BlockedUserDTO[]>;
export declare function reportUser(reporterId: string, reporterDeviceId: string, reportedUserId: string, input: {
    reason: ReportReason;
    details?: string;
    conversationId?: string;
}): Promise<UserReportDTO>;
export declare function areContacts(userA: string, userB: string): Promise<boolean>;
export declare function applyProfilePrivacy<T extends {
    id: string;
    avatar: string | null;
}>(viewerUserId: string, profile: T): Promise<T>;
//# sourceMappingURL=privacy.service.d.ts.map