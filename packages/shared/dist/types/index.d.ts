import type { CallEndReason, CallStatus, CallType, ConversationType, DeviceSecurityEventType, DeviceType, GroupRole, MessageType, PrivacyVisibilityLevel, ReportReason, UserStatus } from "../constants/index.js";
export interface PublicUserDTO {
    id: string;
    username: string;
    displayName: string;
    email?: string | null;
    avatar: string | null;
    bio: string;
    status: UserStatus;
    createdAt: string;
    updatedAt: string;
}
export interface DeviceDTO {
    id: string;
    userId: string;
    deviceId: string;
    deviceName: string;
    identityPublicKey?: string | null;
    registrationId?: number | null;
    lastSeen: string;
    revoked: boolean;
    createdAt: string;
}
export interface AuthTokenPair {
    accessToken: string;
    refreshToken: string;
    accessTokenExpiresIn: string;
    refreshTokenExpiresAt: string;
}
export interface AuthSessionResponse {
    user: PublicUserDTO;
    device: DeviceDTO;
    tokens: AuthTokenPair;
}
export interface ConversationMemberDTO {
    conversationId: string;
    userId: string;
    role: GroupRole;
    joinedAt: string;
    lastDeliveredSeq: number;
    lastReadSeq: number;
}
export interface ConversationDTO {
    id: string;
    type: ConversationType;
    participants: string[];
    participantProfiles?: PublicUserDTO[];
    title?: string | null;
    avatar?: string | null;
    lastMessageAt: string | null;
    lastMessageSeq: number;
    createdAt: string;
    updatedAt: string;
}
export interface GroupMemberDTO {
    conversationId: string;
    userId: string;
    role: GroupRole;
    joinedAt: string;
}
export interface MessageReceiptDTO {
    messageId: string;
    conversationId: string;
    recipientUserId: string;
    recipientDeviceId: string;
    status: "delivered" | "read";
    deliveredAt: string | null;
    readAt: string | null;
}
export interface EncryptedMessageDTO {
    id: string;
    conversationId: string;
    senderId: string;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    type: MessageType;
    ciphertext: string;
    protocolVersion: number;
    createdAt: string;
    expiresAt: string | null;
}
export interface SendMessageResponse {
    message: EncryptedMessageDTO;
    duplicate: boolean;
}
export interface PaginatedMessagesResponse {
    messages: EncryptedMessageDTO[];
    nextCursor: number | null;
    hasMore: boolean;
    lastMessageSeq: number;
}
export interface SocketAckError {
    code: string;
    message: string;
    details?: unknown;
}
export type SocketAck<T> = {
    ok: true;
    data: T;
} | {
    ok: false;
    error: SocketAckError;
};
export interface TypingEventPayload {
    conversationId: string;
    userId: string;
    deviceId: string;
}
export interface AttachmentDTO {
    id: string;
    conversationId: string;
    storageKey: string;
    encrypted: boolean;
    mimeType: string;
    size: number;
    createdAt: string;
}
export interface CallRecordDTO {
    id: string;
    conversationId: string;
    clientCallId: string;
    callerId: string;
    callerDeviceId: string;
    calleeId: string;
    calleeDeviceId: string | null;
    type: CallType;
    status: CallStatus;
    startedAt: string;
    ringExpiresAt: string;
    acceptedAt: string | null;
    endedAt: string | null;
    durationSeconds: number;
    endReason: CallEndReason | null;
    missed: boolean;
    endedByUserId: string | null;
    endedByDeviceId: string | null;
    createdAt: string;
    updatedAt: string;
}
export interface ApiErrorResponse {
    error: {
        code: string;
        message: string;
        details?: unknown;
    };
}
export interface CompositeIdentityPublicDTO {
    version: 1;
    x25519PublicKey: string;
    ed25519PublicKey: string;
}
export interface SignedEcPreKeyPublicDTO {
    keyId: number;
    publicKey: string;
    signature: string;
}
export interface OneTimeEcPreKeyPublicDTO {
    keyId: number;
    publicKey: string;
}
export interface SignedKemPreKeyPublicDTO {
    keyId: number;
    publicKey: string;
    signature: string;
}
export interface DeviceKeySummaryDTO {
    userId: string;
    deviceId: string;
    deviceName: string;
    signalDeviceId: number;
    registrationId: number;
    identity: CompositeIdentityPublicDTO;
    identityCommitment: string;
    ecSignedPreKey: SignedEcPreKeyPublicDTO;
    kemLastResortPreKey: SignedKemPreKeyPublicDTO;
    ecOneTimePreKeysRemaining: number;
    kemOneTimePreKeysRemaining: number;
    revoked: boolean;
    lastSeen: string;
    rotatedAt: string | null;
}
export interface ClaimedPreKeyBundleDTO {
    userId: string;
    deviceId: string;
    signalDeviceId: number;
    registrationId: number;
    identity: CompositeIdentityPublicDTO;
    ecSignedPreKey: SignedEcPreKeyPublicDTO;
    ecOneTimePreKey: OneTimeEcPreKeyPublicDTO | null;
    kemLastResortPreKey: SignedKemPreKeyPublicDTO | null;
    kemOneTimePreKey: SignedKemPreKeyPublicDTO | null;
}
export interface PreKeyStatusDTO {
    deviceId: string;
    ecOneTimePreKeysRemaining: number;
    kemOneTimePreKeysRemaining: number;
    needsReplenishment: boolean;
}
export declare const SIGNAL_ENVELOPE_PROTOCOL_VERSION = 2;
export interface GroupDTO {
    id: string;
    mlsGroupId: string;
    name: string;
    description: string;
    avatar: string | null;
    ciphersuite: string;
    createdBy: string;
    currentEpoch: number;
    lastMessageSeq: number;
    lastMessageAt: string | null;
    createdAt: string;
    updatedAt: string;
}
export interface GroupDeviceDTO {
    groupId: string;
    userId: string;
    deviceId: string;
    leafIndex: number;
    status: "active" | "removed" | "revoked";
    joinedAtEpoch: number;
    removedInEpoch: number | null;
    addedBy: string;
    joinedAt: string;
}
export interface ClaimedMlsKeyPackageDTO {
    id: string;
    userId: string;
    deviceId: string;
    ciphersuite: string;
    keyPackage: string;
}
export interface GroupEpochDTO {
    groupId: string;
    epoch: number;
    action: "genesis" | "add" | "remove" | "update";
    actorUserId: string;
    actorDeviceId: string;
    commitMessage: string | null;
    ratchetTree: string;
    targetUserId: string | null;
    targetDeviceId: string | null;
    targetLeafIndex: number | null;
    createdAt: string;
}
export interface GroupWelcomeDTO {
    groupId: string;
    mlsGroupId: string;
    epoch: number;
    recipientUserId: string;
    recipientDeviceId: string;
    welcomeMessage: string;
    ratchetTree: string;
    senderUserId: string;
    senderDeviceId: string;
    createdAt: string;
}
export interface GroupMessageDTO {
    id: string;
    groupId: string;
    epoch: number;
    seq: number;
    senderId: string;
    senderDeviceId: string;
    clientMessageId: string;
    type: MessageType;
    ciphertext: string;
    protocolVersion: number;
    createdAt: string;
}
export interface SendGroupMessageResponse {
    message: GroupMessageDTO;
    duplicate: boolean;
}
export interface PaginatedGroupMessagesResponse {
    messages: GroupMessageDTO[];
    nextCursor: number | null;
    hasMore: boolean;
    lastMessageSeq: number;
    currentEpoch: number;
}
export interface GroupEventDTO {
    id: string;
    groupId: string;
    epoch: number;
    type: string;
    actorUserId: string;
    actorDeviceId: string | null;
    targetUserId: string | null;
    targetDeviceId: string | null;
    createdAt: string;
}
export interface GroupDetailsDTO {
    group: GroupDTO;
    members: Array<{
        userId: string;
        role: GroupRole;
        status: "active" | "removed";
        joinedAtEpoch: number;
        removedInEpoch: number | null;
    }>;
    devices: GroupDeviceDTO[];
    latestRatchetTree: string;
}
export interface AttachmentRecordDTO {
    id: string;
    ownerId: string;
    scope: "private" | "group";
    conversationId: string | null;
    groupId: string | null;
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    storageKey: string;
    encrypted: true;
    mimeType: "application/octet-stream";
    size: number;
    ciphertextSha256: string;
    status: "pending" | "ready" | "deleted";
    uploadExpiresAt: string;
    completedAt: string | null;
    createdAt: string;
}
export interface MediaUploadUrlResponse {
    attachment: AttachmentRecordDTO;
    uploadUrl: string;
    expiresInSeconds: number;
    method: "PUT";
    requiredHeaders: {
        "Content-Type": "application/octet-stream";
    };
    resumed: boolean;
}
export interface MediaDownloadUrlResponse {
    attachment: AttachmentRecordDTO;
    downloadUrl: string;
    expiresInSeconds: number;
}
/**
 * Sent strictly INSIDE an E2EE message (Signal 1:1 or MLS Group),
 * NEVER stored in MongoDB attachment metadata or MinIO object metadata.
 */
export interface EncryptedMediaDescriptor {
    version: 1;
    attachmentId: string;
    scope: "private" | "group";
    targetId: string;
    category: "image" | "video" | "document" | "voice";
    key: string;
    noncePrefix: string;
    chunkSize: number;
    chunkCount: number;
    ciphertextSize: number;
    ciphertextSha256: string;
    mimeType: string;
    fileName?: string;
    durationMs?: number;
    waveform?: number[];
}
export interface IceServerConfigDTO {
    urls: string[];
    username?: string;
    credential?: string;
}
export interface TurnCredentialsResponse {
    iceServers: IceServerConfigDTO[];
    ttlSeconds: number;
    expiresAt: string;
    transportPolicy: "all" | "relay";
    turnConfigured: boolean;
}
export interface PaginatedCallHistoryResponse {
    calls: CallRecordDTO[];
    nextCursor: string | null;
    hasMore: boolean;
}
export interface CallSignalEventDTO {
    callId: string;
    conversationId: string;
    fromUserId: string;
    fromDeviceId: string;
    signalId: string;
    signalSeq: number;
    sentAt: string;
    call?: CallRecordDTO;
    reason?: CallEndReason;
    sdp?: {
        type: "offer" | "answer";
        sdp: string;
    };
    iceRestart?: boolean;
    identityEnvelopeCiphertext?: string;
    identityEnvelopeProtocolVersion?: number;
    candidate?: {
        candidate: string;
        sdpMid?: string | null;
        sdpMLineIndex?: number | null;
        usernameFragment?: string | null;
    };
}
/**
 * Sent strictly INSIDE the authenticated Signal 1:1 E2EE session (never trusted from
 * raw Socket.IO signaling metadata alone) to bind WebRTC DTLS-SRTP certificates to
 * authenticated participant identities and detect signaling-server MITM attacks.
 */
export interface CallIdentityBindingPayload {
    version: 1;
    callId: string;
    role: "caller" | "callee";
    userId: string;
    deviceId: string;
    peerUserId: string;
    peerDeviceId: string;
    dtlsFingerprints: string[];
    sdpSha256: string;
    issuedAt: string;
}
export interface PrivacySettingsDTO {
    userId: string;
    lastSeenVisibility: PrivacyVisibilityLevel;
    onlineStatusVisibility: PrivacyVisibilityLevel;
    profilePhotoVisibility: PrivacyVisibilityLevel;
    readReceiptsEnabled: boolean;
    typingIndicatorsEnabled: boolean;
    disappearingMessageDefaultSeconds: number | null;
    unknownDeviceAlertEnabled: boolean;
    updatedAt: string;
}
export interface BlockedUserDTO {
    userId: string;
    username: string;
    displayName: string;
    blockedAt: string;
}
export interface UserReportDTO {
    id: string;
    reporterId: string;
    reportedUserId: string;
    reason: ReportReason;
    conversationId: string | null;
    status: "pending" | "reviewed" | "dismissed" | "actioned";
    createdAt: string;
}
export interface LinkedDeviceSecurityDTO {
    id: string;
    deviceId: string;
    deviceName: string;
    deviceType: DeviceType;
    lastSeen: string;
    revoked: boolean;
    revokedAt: string | null;
    hasSignalKeys: boolean;
    identityCommitment: string | null;
    activeSessionsCount: number;
    isCurrentDevice: boolean;
    unknownDeviceWarning: boolean;
    createdAt: string;
}
export interface DeviceSecurityEventDTO {
    id: string;
    userId: string;
    deviceId: string | null;
    eventType: DeviceSecurityEventType;
    actorUserId: string | null;
    actorDeviceId: string | null;
    metadata: Record<string, string | number | boolean | null>;
    createdAt: string;
}
export interface SecurityDashboardDTO {
    privacySettings: PrivacySettingsDTO;
    blockedUsersCount: number;
    activeDevicesCount: number;
    revokedDevicesCount: number;
    recentSecurityEventsCount: number;
    pendingDeletion: AccountDeletionStatusDTO | null;
}
export interface AccountExportDTO {
    exportedAt: string;
    schemaVersion: 1;
    attestations: {
        containsPrivateKeys: false;
        containsPlaintextMessages: false;
        containsPasswordHash: false;
        containsRefreshTokens: false;
    };
    profile: PublicUserDTO;
    privacySettings: PrivacySettingsDTO;
    devices: Array<{
        deviceId: string;
        deviceName: string;
        deviceType: DeviceType;
        revoked: boolean;
        lastSeen: string;
        createdAt: string;
        identityCommitment: string | null;
    }>;
    blockedUserIds: string[];
    conversations: Array<{
        id: string;
        type: ConversationType;
        participants: string[];
        createdAt: string;
        lastMessageAt: string | null;
    }>;
    groups: Array<{
        groupId: string;
        role: GroupRole;
        status: "active" | "removed";
        joinedAtEpoch: number;
        removedInEpoch: number | null;
    }>;
    encryptedMessages: Array<{
        id: string;
        conversationId: string;
        senderId: string;
        senderDeviceId: string;
        type: MessageType;
        protocolVersion: number;
        ciphertext: string;
        createdAt: string;
        expiresAt: string | null;
    }>;
    calls: Array<{
        id: string;
        conversationId: string;
        callerId: string;
        calleeId: string;
        type: CallType;
        status: CallStatus;
        durationSeconds: number;
        startedAt: string;
        endedAt: string | null;
    }>;
    securityEvents: DeviceSecurityEventDTO[];
}
export interface AccountDeletionStatusDTO {
    id: string;
    status: "pending" | "completed" | "failed";
    requestedAt: string;
    logicalDeletedAt: string | null;
    purgeAfter: string;
    backupRetentionDays: number;
    revokedSessionsCount: number;
    revokedDevicesCount: number;
    deletedMediaObjectsCount: number;
    policySummary: string;
}
//# sourceMappingURL=index.d.ts.map