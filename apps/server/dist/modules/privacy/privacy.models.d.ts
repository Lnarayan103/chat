import mongoose, { type HydratedDocument, type InferSchemaType } from "mongoose";
import { type AccountDeletionStatusDTO, type DeviceSecurityEventDTO, type PrivacySettingsDTO, type UserReportDTO } from "@narayan-chat/shared";
declare const privacySettingsSchema: mongoose.Schema<any, mongoose.Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    userId: mongoose.Types.ObjectId;
    lastSeenVisibility: "everyone" | "contacts" | "nobody";
    onlineStatusVisibility: "everyone" | "contacts" | "nobody";
    profilePhotoVisibility: "everyone" | "contacts" | "nobody";
    readReceiptsEnabled: boolean;
    typingIndicatorsEnabled: boolean;
    unknownDeviceAlertEnabled: boolean;
    disappearingMessageDefaultSeconds?: number | null | undefined;
} & mongoose.DefaultTimestampProps, mongoose.Document<unknown, {}, mongoose.FlatRecord<{
    userId: mongoose.Types.ObjectId;
    lastSeenVisibility: "everyone" | "contacts" | "nobody";
    onlineStatusVisibility: "everyone" | "contacts" | "nobody";
    profilePhotoVisibility: "everyone" | "contacts" | "nobody";
    readReceiptsEnabled: boolean;
    typingIndicatorsEnabled: boolean;
    unknownDeviceAlertEnabled: boolean;
    disappearingMessageDefaultSeconds?: number | null | undefined;
} & mongoose.DefaultTimestampProps>, {}, mongoose.MergeType<mongoose.DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & mongoose.FlatRecord<{
    userId: mongoose.Types.ObjectId;
    lastSeenVisibility: "everyone" | "contacts" | "nobody";
    onlineStatusVisibility: "everyone" | "contacts" | "nobody";
    profilePhotoVisibility: "everyone" | "contacts" | "nobody";
    readReceiptsEnabled: boolean;
    typingIndicatorsEnabled: boolean;
    unknownDeviceAlertEnabled: boolean;
    disappearingMessageDefaultSeconds?: number | null | undefined;
} & mongoose.DefaultTimestampProps> & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}>;
export type PrivacySettingsType = InferSchemaType<typeof privacySettingsSchema>;
export type PrivacySettingsDocument = HydratedDocument<PrivacySettingsType>;
export declare const PrivacySettingsModel: mongoose.Model<{
    userId: mongoose.Types.ObjectId;
    lastSeenVisibility: "everyone" | "contacts" | "nobody";
    onlineStatusVisibility: "everyone" | "contacts" | "nobody";
    profilePhotoVisibility: "everyone" | "contacts" | "nobody";
    readReceiptsEnabled: boolean;
    typingIndicatorsEnabled: boolean;
    unknownDeviceAlertEnabled: boolean;
    disappearingMessageDefaultSeconds?: number | null | undefined;
} & mongoose.DefaultTimestampProps, {}, {}, {}, mongoose.Document<unknown, {}, {
    userId: mongoose.Types.ObjectId;
    lastSeenVisibility: "everyone" | "contacts" | "nobody";
    onlineStatusVisibility: "everyone" | "contacts" | "nobody";
    profilePhotoVisibility: "everyone" | "contacts" | "nobody";
    readReceiptsEnabled: boolean;
    typingIndicatorsEnabled: boolean;
    unknownDeviceAlertEnabled: boolean;
    disappearingMessageDefaultSeconds?: number | null | undefined;
} & mongoose.DefaultTimestampProps, {}, {}> & {
    userId: mongoose.Types.ObjectId;
    lastSeenVisibility: "everyone" | "contacts" | "nobody";
    onlineStatusVisibility: "everyone" | "contacts" | "nobody";
    profilePhotoVisibility: "everyone" | "contacts" | "nobody";
    readReceiptsEnabled: boolean;
    typingIndicatorsEnabled: boolean;
    unknownDeviceAlertEnabled: boolean;
    disappearingMessageDefaultSeconds?: number | null | undefined;
} & mongoose.DefaultTimestampProps & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function toPrivacySettingsDTO(doc: PrivacySettingsDocument): PrivacySettingsDTO;
declare const blockedUserSchema: mongoose.Schema<any, mongoose.Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}, {
    blockerId: mongoose.Types.ObjectId;
    blockedId: mongoose.Types.ObjectId;
    reason?: string | null | undefined;
    createdAt: NativeDate;
}, mongoose.Document<unknown, {}, mongoose.FlatRecord<{
    blockerId: mongoose.Types.ObjectId;
    blockedId: mongoose.Types.ObjectId;
    reason?: string | null | undefined;
    createdAt: NativeDate;
}>, {}, mongoose.MergeType<mongoose.DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}>> & mongoose.FlatRecord<{
    blockerId: mongoose.Types.ObjectId;
    blockedId: mongoose.Types.ObjectId;
    reason?: string | null | undefined;
    createdAt: NativeDate;
}> & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}>;
export type BlockedUserType = InferSchemaType<typeof blockedUserSchema>;
export declare const BlockedUserModel: mongoose.Model<{
    blockerId: mongoose.Types.ObjectId;
    blockedId: mongoose.Types.ObjectId;
    reason?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}, {}, mongoose.Document<unknown, {}, {
    blockerId: mongoose.Types.ObjectId;
    blockedId: mongoose.Types.ObjectId;
    reason?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}> & {
    blockerId: mongoose.Types.ObjectId;
    blockedId: mongoose.Types.ObjectId;
    reason?: string | null | undefined;
    createdAt: NativeDate;
} & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}, any>;
declare const userReportSchema: mongoose.Schema<any, mongoose.Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: true;
    };
}, {
    status: "pending" | "reviewed" | "dismissed" | "actioned";
    reason: "spam" | "harassment" | "impersonation" | "malware" | "other";
    reporterId: mongoose.Types.ObjectId;
    reportedUserId: mongoose.Types.ObjectId;
    details?: string | null | undefined;
    conversationId?: mongoose.Types.ObjectId | null | undefined;
    createdAt: NativeDate;
    updatedAt: NativeDate;
}, mongoose.Document<unknown, {}, mongoose.FlatRecord<{
    status: "pending" | "reviewed" | "dismissed" | "actioned";
    reason: "spam" | "harassment" | "impersonation" | "malware" | "other";
    reporterId: mongoose.Types.ObjectId;
    reportedUserId: mongoose.Types.ObjectId;
    details?: string | null | undefined;
    conversationId?: mongoose.Types.ObjectId | null | undefined;
    createdAt: NativeDate;
    updatedAt: NativeDate;
}>, {}, mongoose.MergeType<mongoose.DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: true;
    };
}>> & mongoose.FlatRecord<{
    status: "pending" | "reviewed" | "dismissed" | "actioned";
    reason: "spam" | "harassment" | "impersonation" | "malware" | "other";
    reporterId: mongoose.Types.ObjectId;
    reportedUserId: mongoose.Types.ObjectId;
    details?: string | null | undefined;
    conversationId?: mongoose.Types.ObjectId | null | undefined;
    createdAt: NativeDate;
    updatedAt: NativeDate;
}> & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}>;
export type UserReportType = InferSchemaType<typeof userReportSchema>;
export type UserReportDocument = HydratedDocument<UserReportType>;
export declare const UserReportModel: mongoose.Model<{
    status: "pending" | "reviewed" | "dismissed" | "actioned";
    reason: "spam" | "harassment" | "impersonation" | "malware" | "other";
    reporterId: mongoose.Types.ObjectId;
    reportedUserId: mongoose.Types.ObjectId;
    details?: string | null | undefined;
    conversationId?: mongoose.Types.ObjectId | null | undefined;
    createdAt: NativeDate;
    updatedAt: NativeDate;
}, {}, {}, {}, mongoose.Document<unknown, {}, {
    status: "pending" | "reviewed" | "dismissed" | "actioned";
    reason: "spam" | "harassment" | "impersonation" | "malware" | "other";
    reporterId: mongoose.Types.ObjectId;
    reportedUserId: mongoose.Types.ObjectId;
    details?: string | null | undefined;
    conversationId?: mongoose.Types.ObjectId | null | undefined;
    createdAt: NativeDate;
    updatedAt: NativeDate;
}, {}, {}> & {
    status: "pending" | "reviewed" | "dismissed" | "actioned";
    reason: "spam" | "harassment" | "impersonation" | "malware" | "other";
    reporterId: mongoose.Types.ObjectId;
    reportedUserId: mongoose.Types.ObjectId;
    details?: string | null | undefined;
    conversationId?: mongoose.Types.ObjectId | null | undefined;
    createdAt: NativeDate;
    updatedAt: NativeDate;
} & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function toUserReportDTO(doc: UserReportDocument): UserReportDTO;
declare const deviceSecurityEventSchema: mongoose.Schema<any, mongoose.Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}, {
    userId: mongoose.Types.ObjectId;
    eventType: "device_registered" | "device_unknown_alert" | "device_revoked" | "remote_logout" | "identity_key_changed" | "signal_session_reset" | "mls_device_removed" | "privacy_updated" | "user_blocked" | "user_unblocked" | "user_reported" | "account_exported" | "account_deletion_requested" | "account_deleted";
    metadata: any;
    deviceId?: string | null | undefined;
    actorUserId?: mongoose.Types.ObjectId | null | undefined;
    actorDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}, mongoose.Document<unknown, {}, mongoose.FlatRecord<{
    userId: mongoose.Types.ObjectId;
    eventType: "device_registered" | "device_unknown_alert" | "device_revoked" | "remote_logout" | "identity_key_changed" | "signal_session_reset" | "mls_device_removed" | "privacy_updated" | "user_blocked" | "user_unblocked" | "user_reported" | "account_exported" | "account_deletion_requested" | "account_deleted";
    metadata: any;
    deviceId?: string | null | undefined;
    actorUserId?: mongoose.Types.ObjectId | null | undefined;
    actorDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}>, {}, mongoose.MergeType<mongoose.DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}>> & mongoose.FlatRecord<{
    userId: mongoose.Types.ObjectId;
    eventType: "device_registered" | "device_unknown_alert" | "device_revoked" | "remote_logout" | "identity_key_changed" | "signal_session_reset" | "mls_device_removed" | "privacy_updated" | "user_blocked" | "user_unblocked" | "user_reported" | "account_exported" | "account_deletion_requested" | "account_deleted";
    metadata: any;
    deviceId?: string | null | undefined;
    actorUserId?: mongoose.Types.ObjectId | null | undefined;
    actorDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}> & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}>;
export type DeviceSecurityEventTypeSchema = InferSchemaType<typeof deviceSecurityEventSchema>;
export type DeviceSecurityEventDocument = HydratedDocument<DeviceSecurityEventTypeSchema>;
export declare const DeviceSecurityEventModel: mongoose.Model<{
    userId: mongoose.Types.ObjectId;
    eventType: "device_registered" | "device_unknown_alert" | "device_revoked" | "remote_logout" | "identity_key_changed" | "signal_session_reset" | "mls_device_removed" | "privacy_updated" | "user_blocked" | "user_unblocked" | "user_reported" | "account_exported" | "account_deletion_requested" | "account_deleted";
    metadata: any;
    deviceId?: string | null | undefined;
    actorUserId?: mongoose.Types.ObjectId | null | undefined;
    actorDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}, {}, mongoose.Document<unknown, {}, {
    userId: mongoose.Types.ObjectId;
    eventType: "device_registered" | "device_unknown_alert" | "device_revoked" | "remote_logout" | "identity_key_changed" | "signal_session_reset" | "mls_device_removed" | "privacy_updated" | "user_blocked" | "user_unblocked" | "user_reported" | "account_exported" | "account_deletion_requested" | "account_deleted";
    metadata: any;
    deviceId?: string | null | undefined;
    actorUserId?: mongoose.Types.ObjectId | null | undefined;
    actorDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}> & {
    userId: mongoose.Types.ObjectId;
    eventType: "device_registered" | "device_unknown_alert" | "device_revoked" | "remote_logout" | "identity_key_changed" | "signal_session_reset" | "mls_device_removed" | "privacy_updated" | "user_blocked" | "user_unblocked" | "user_reported" | "account_exported" | "account_deletion_requested" | "account_deleted";
    metadata: any;
    deviceId?: string | null | undefined;
    actorUserId?: mongoose.Types.ObjectId | null | undefined;
    actorDeviceId?: string | null | undefined;
    createdAt: NativeDate;
} & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function toDeviceSecurityEventDTO(doc: DeviceSecurityEventDocument): DeviceSecurityEventDTO;
declare const privacyAuditLogSchema: mongoose.Schema<any, mongoose.Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}, {
    userId: mongoose.Types.ObjectId;
    metadata: any;
    action: string;
    outcome: "success" | "denied";
    targetId?: string | null | undefined;
    createdAt: NativeDate;
}, mongoose.Document<unknown, {}, mongoose.FlatRecord<{
    userId: mongoose.Types.ObjectId;
    metadata: any;
    action: string;
    outcome: "success" | "denied";
    targetId?: string | null | undefined;
    createdAt: NativeDate;
}>, {}, mongoose.MergeType<mongoose.DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}>> & mongoose.FlatRecord<{
    userId: mongoose.Types.ObjectId;
    metadata: any;
    action: string;
    outcome: "success" | "denied";
    targetId?: string | null | undefined;
    createdAt: NativeDate;
}> & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}>;
export type PrivacyAuditLogType = InferSchemaType<typeof privacyAuditLogSchema>;
export declare const PrivacyAuditLogModel: mongoose.Model<{
    userId: mongoose.Types.ObjectId;
    metadata: any;
    action: string;
    outcome: "success" | "denied";
    targetId?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}, {}, mongoose.Document<unknown, {}, {
    userId: mongoose.Types.ObjectId;
    metadata: any;
    action: string;
    outcome: "success" | "denied";
    targetId?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}> & {
    userId: mongoose.Types.ObjectId;
    metadata: any;
    action: string;
    outcome: "success" | "denied";
    targetId?: string | null | undefined;
    createdAt: NativeDate;
} & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}, any>;
declare const accountDeletionRequestSchema: mongoose.Schema<any, mongoose.Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    status: "pending" | "completed" | "failed";
    userId: mongoose.Types.ObjectId;
    requestedAt: NativeDate;
    purgeAfter: NativeDate;
    backupRetentionDays: number;
    revokedSessionsCount: number;
    revokedDevicesCount: number;
    deletedMediaObjectsCount: number;
    reason?: string | null | undefined;
    logicalDeletedAt?: NativeDate | null | undefined;
    backupPurgedAt?: NativeDate | null | undefined;
    backupPurgeNote?: string | null | undefined;
} & mongoose.DefaultTimestampProps, mongoose.Document<unknown, {}, mongoose.FlatRecord<{
    status: "pending" | "completed" | "failed";
    userId: mongoose.Types.ObjectId;
    requestedAt: NativeDate;
    purgeAfter: NativeDate;
    backupRetentionDays: number;
    revokedSessionsCount: number;
    revokedDevicesCount: number;
    deletedMediaObjectsCount: number;
    reason?: string | null | undefined;
    logicalDeletedAt?: NativeDate | null | undefined;
    backupPurgedAt?: NativeDate | null | undefined;
    backupPurgeNote?: string | null | undefined;
} & mongoose.DefaultTimestampProps>, {}, mongoose.MergeType<mongoose.DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & mongoose.FlatRecord<{
    status: "pending" | "completed" | "failed";
    userId: mongoose.Types.ObjectId;
    requestedAt: NativeDate;
    purgeAfter: NativeDate;
    backupRetentionDays: number;
    revokedSessionsCount: number;
    revokedDevicesCount: number;
    deletedMediaObjectsCount: number;
    reason?: string | null | undefined;
    logicalDeletedAt?: NativeDate | null | undefined;
    backupPurgedAt?: NativeDate | null | undefined;
    backupPurgeNote?: string | null | undefined;
} & mongoose.DefaultTimestampProps> & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}>;
export type AccountDeletionRequestType = InferSchemaType<typeof accountDeletionRequestSchema>;
export type AccountDeletionRequestDocument = HydratedDocument<AccountDeletionRequestType>;
export declare const AccountDeletionRequestModel: mongoose.Model<{
    status: "pending" | "completed" | "failed";
    userId: mongoose.Types.ObjectId;
    requestedAt: NativeDate;
    purgeAfter: NativeDate;
    backupRetentionDays: number;
    revokedSessionsCount: number;
    revokedDevicesCount: number;
    deletedMediaObjectsCount: number;
    reason?: string | null | undefined;
    logicalDeletedAt?: NativeDate | null | undefined;
    backupPurgedAt?: NativeDate | null | undefined;
    backupPurgeNote?: string | null | undefined;
} & mongoose.DefaultTimestampProps, {}, {}, {}, mongoose.Document<unknown, {}, {
    status: "pending" | "completed" | "failed";
    userId: mongoose.Types.ObjectId;
    requestedAt: NativeDate;
    purgeAfter: NativeDate;
    backupRetentionDays: number;
    revokedSessionsCount: number;
    revokedDevicesCount: number;
    deletedMediaObjectsCount: number;
    reason?: string | null | undefined;
    logicalDeletedAt?: NativeDate | null | undefined;
    backupPurgedAt?: NativeDate | null | undefined;
    backupPurgeNote?: string | null | undefined;
} & mongoose.DefaultTimestampProps, {}, {}> & {
    status: "pending" | "completed" | "failed";
    userId: mongoose.Types.ObjectId;
    requestedAt: NativeDate;
    purgeAfter: NativeDate;
    backupRetentionDays: number;
    revokedSessionsCount: number;
    revokedDevicesCount: number;
    deletedMediaObjectsCount: number;
    reason?: string | null | undefined;
    logicalDeletedAt?: NativeDate | null | undefined;
    backupPurgedAt?: NativeDate | null | undefined;
    backupPurgeNote?: string | null | undefined;
} & mongoose.DefaultTimestampProps & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function toAccountDeletionStatusDTO(doc: AccountDeletionRequestDocument): AccountDeletionStatusDTO;
export {};
//# sourceMappingURL=privacy.models.d.ts.map