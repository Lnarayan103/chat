import type { AccountDeletionStatusDTO, AccountExportDTO, AnswerCallInput, AttachmentRecordDTO, AuthSessionResponse, BlockUserInput, BlockedUserDTO, CallHistoryQueryInput, CallRecordDTO, DeleteAccountInput, DeviceSecurityEventDTO, ExportAccountInput, LinkedDeviceSecurityDTO, PrivacySettingsDTO, ReportUserInput, SecurityDashboardDTO, SecurityEventsQueryInput, UpdatePrivacySettingsInput, UserReportDTO, ClaimMlsKeyPackageInput, ClaimPreKeysInput, ClaimedMlsKeyPackageDTO, ClaimedPreKeyBundleDTO, CommitMlsEpochInput, CompleteMediaUploadInput, ConversationDTO, CreateCallInput, CreateMlsGroupInput, CreatePrivateConversationInput, EndCallInput, PaginatedCallHistoryResponse, TurnCredentialsResponse, DeviceDTO, DeviceKeySummaryDTO, GroupDTO, GroupDetailsDTO, GroupEpochDTO, GroupEventDTO, GroupWelcomeDTO, LoginInput, LogoutInput, MediaDownloadUrlResponse, MediaUploadUrlResponse, MessageReceiptDTO, MessageReceiptInput, MessagesQueryInput, PaginatedGroupMessagesResponse, PaginatedMessagesResponse, PreKeyStatusDTO, PublicUserDTO, RefreshTokenInput, RegisterInput, RegisterKeysInput, RequestMediaUploadUrlInput, RequestVoiceUploadUrlInput, RotateSignedPreKeyInput, SendGroupMessageInput, SendGroupMessageResponse, SendMessageInput, SendMessageResponse, UpdateProfileInput, UploadMlsKeyPackagesInput, UploadPreKeysInput } from "@narayan-chat/shared";
export interface ApiClientConfig {
    baseUrl: string;
    getAccessToken?: () => string | null | Promise<string | null>;
    credentials?: RequestCredentials;
    defaultHeaders?: Record<string, string>;
}
export declare class ApiClientError extends Error {
    readonly status: number;
    readonly code: string;
    readonly details?: unknown;
    constructor(status: number, code: string, message: string, details?: unknown);
}
export declare class NarayanApiClient {
    private readonly baseUrl;
    private readonly getAccessToken?;
    private readonly credentials?;
    private readonly defaultHeaders;
    constructor(config: ApiClientConfig);
    private request;
    health(): Promise<{
        status: string;
        application: string;
        version: string;
        database: string;
    }>;
    register(payload: RegisterInput): Promise<AuthSessionResponse>;
    login(payload: LoginInput): Promise<AuthSessionResponse>;
    refresh(payload?: RefreshTokenInput | Record<string, never>): Promise<AuthSessionResponse>;
    logout(payload?: LogoutInput): Promise<void>;
    me(): Promise<{
        user: PublicUserDTO;
        device: DeviceDTO;
    }>;
    updateProfile(payload: UpdateProfileInput): Promise<{
        user: PublicUserDTO;
    }>;
    searchUsers(query: string): Promise<{
        users: PublicUserDTO[];
    }>;
    getUser(id: string): Promise<{
        user: PublicUserDTO;
    }>;
    listDevices(): Promise<{
        devices: DeviceDTO[];
    }>;
    revokeDevice(deviceId: string): Promise<void>;
    listConversations(): Promise<{
        conversations: ConversationDTO[];
    }>;
    createPrivateConversation(payload: CreatePrivateConversationInput): Promise<{
        conversation: ConversationDTO;
        created: boolean;
    }>;
    listMessages(conversationId: string, query?: Partial<MessagesQueryInput>): Promise<PaginatedMessagesResponse>;
    sendMessage(payload: SendMessageInput): Promise<SendMessageResponse>;
    updateReceipt(messageId: string, payload: MessageReceiptInput): Promise<{
        receipt: MessageReceiptDTO;
    }>;
    registerKeys(payload: RegisterKeysInput): Promise<{
        keyBundle: DeviceKeySummaryDTO;
    }>;
    listOwnKeyDevices(): Promise<{
        devices: DeviceKeySummaryDTO[];
    }>;
    getUserKeys(userId: string): Promise<{
        userId: string;
        devices: DeviceKeySummaryDTO[];
    }>;
    getDeviceKey(userId: string, deviceId: string): Promise<{
        device: DeviceKeySummaryDTO;
    }>;
    uploadPreKeys(payload: UploadPreKeysInput): Promise<PreKeyStatusDTO>;
    claimPreKeys(payload: ClaimPreKeysInput): Promise<{
        bundles: ClaimedPreKeyBundleDTO[];
    }>;
    rotateSignedPreKeys(payload: RotateSignedPreKeyInput): Promise<{
        keyBundle: DeviceKeySummaryDTO;
    }>;
    uploadMlsKeyPackages(payload: UploadMlsKeyPackagesInput): Promise<{
        available: number;
    }>;
    claimMlsKeyPackage(payload: ClaimMlsKeyPackageInput): Promise<{
        keyPackages: ClaimedMlsKeyPackageDTO[];
    }>;
    createGroup(payload: CreateMlsGroupInput): Promise<{
        group: GroupDTO;
    }>;
    listGroups(): Promise<{
        groups: GroupDTO[];
    }>;
    getGroup(groupId: string): Promise<GroupDetailsDTO>;
    commitGroupEpoch(groupId: string, payload: CommitMlsEpochInput): Promise<{
        group: GroupDTO;
        epoch: GroupEpochDTO;
        event: GroupEventDTO;
    }>;
    getGroupEpochs(groupId: string, afterEpoch?: number): Promise<{
        epochs: GroupEpochDTO[];
        currentEpoch: number;
    }>;
    listGroupWelcomes(): Promise<{
        welcomes: GroupWelcomeDTO[];
    }>;
    sendGroupMessage(groupId: string, payload: SendGroupMessageInput): Promise<SendGroupMessageResponse>;
    listGroupMessages(groupId: string, query?: Partial<MessagesQueryInput>): Promise<PaginatedGroupMessagesResponse>;
    listGroupEvents(groupId: string, afterEpoch?: number): Promise<{
        events: GroupEventDTO[];
    }>;
    requestMediaUploadUrl(payload: RequestMediaUploadUrlInput): Promise<MediaUploadUrlResponse>;
    completeMediaUpload(payload: CompleteMediaUploadInput): Promise<{
        attachment: AttachmentRecordDTO;
    }>;
    getMedia(attachmentId: string): Promise<{
        attachment: AttachmentRecordDTO;
    }>;
    getMediaDownloadUrl(attachmentId: string): Promise<MediaDownloadUrlResponse>;
    deleteMedia(attachmentId: string): Promise<void>;
    requestVoiceUploadUrl(payload: RequestVoiceUploadUrlInput): Promise<MediaUploadUrlResponse>;
    completeVoiceUpload(payload: CompleteMediaUploadInput): Promise<{
        attachment: AttachmentRecordDTO;
    }>;
    getTurnCredentials(options?: {
        forceRelay?: boolean;
    }): Promise<TurnCredentialsResponse>;
    createCall(payload: CreateCallInput): Promise<{
        call: CallRecordDTO;
        duplicate: boolean;
    }>;
    answerCall(callId: string, payload?: AnswerCallInput): Promise<{
        call: CallRecordDTO;
    }>;
    endCall(callId: string, payload?: EndCallInput): Promise<{
        call: CallRecordDTO;
    }>;
    getCall(callId: string): Promise<{
        call: CallRecordDTO;
    }>;
    getCallHistory(query?: Partial<CallHistoryQueryInput>): Promise<PaginatedCallHistoryResponse>;
    getPrivacySettings(): Promise<{
        settings: PrivacySettingsDTO;
    }>;
    updatePrivacySettings(payload: UpdatePrivacySettingsInput): Promise<{
        settings: PrivacySettingsDTO;
    }>;
    listBlockedUsers(): Promise<{
        blocked: BlockedUserDTO[];
    }>;
    blockUser(userId: string, payload?: BlockUserInput): Promise<{
        blocked: BlockedUserDTO;
    }>;
    unblockUser(userId: string): Promise<void>;
    reportUser(userId: string, payload: ReportUserInput): Promise<{
        report: UserReportDTO;
    }>;
    getSecurityDashboard(): Promise<SecurityDashboardDTO>;
    listLinkedDevicesSecurity(): Promise<{
        devices: LinkedDeviceSecurityDTO[];
    }>;
    revokeLinkedDeviceSecurity(deviceId: string): Promise<{
        deviceId: string;
        revokedSessionsCount: number;
        mlsGroupsAffected: number;
        callsTerminated: number;
    }>;
    listSecurityEvents(query?: Partial<SecurityEventsQueryInput>): Promise<{
        events: DeviceSecurityEventDTO[];
        nextCursor: string | null;
        hasMore: boolean;
    }>;
    exportAccount(payload?: Partial<ExportAccountInput>): Promise<AccountExportDTO>;
    deleteAccount(payload: DeleteAccountInput): Promise<AccountDeletionStatusDTO>;
}
//# sourceMappingURL=index.d.ts.map