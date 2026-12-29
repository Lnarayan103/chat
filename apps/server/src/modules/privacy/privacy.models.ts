import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import {
  DEVICE_SECURITY_EVENT_TYPES,
  PRIVACY_VISIBILITY_LEVELS,
  REPORT_REASONS,
  type AccountDeletionStatusDTO,
  type DeviceSecurityEventDTO,
  type PrivacySettingsDTO,
  type UserReportDTO
} from "@narayan-chat/shared";

// 1. privacy_settings
const privacySettingsSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    lastSeenVisibility: { type: String, enum: PRIVACY_VISIBILITY_LEVELS, default: "everyone" },
    onlineStatusVisibility: { type: String, enum: PRIVACY_VISIBILITY_LEVELS, default: "everyone" },
    profilePhotoVisibility: { type: String, enum: PRIVACY_VISIBILITY_LEVELS, default: "everyone" },
    readReceiptsEnabled: { type: Boolean, default: true },
    typingIndicatorsEnabled: { type: Boolean, default: true },
    disappearingMessageDefaultSeconds: { type: Number, default: null },
    unknownDeviceAlertEnabled: { type: Boolean, default: true }
  },
  { collection: "privacy_settings", timestamps: true }
);

export type PrivacySettingsType = InferSchemaType<typeof privacySettingsSchema>;
export type PrivacySettingsDocument = HydratedDocument<PrivacySettingsType>;
export const PrivacySettingsModel =
  (mongoose.models.PrivacySettings as mongoose.Model<PrivacySettingsType> | undefined) ??
  mongoose.model<PrivacySettingsType>("PrivacySettings", privacySettingsSchema);

export function toPrivacySettingsDTO(doc: PrivacySettingsDocument): PrivacySettingsDTO {
  return {
    userId: doc.userId.toString(),
    lastSeenVisibility: doc.lastSeenVisibility,
    onlineStatusVisibility: doc.onlineStatusVisibility,
    profilePhotoVisibility: doc.profilePhotoVisibility,
    readReceiptsEnabled: Boolean(doc.readReceiptsEnabled),
    typingIndicatorsEnabled: Boolean(doc.typingIndicatorsEnabled),
    disappearingMessageDefaultSeconds: doc.disappearingMessageDefaultSeconds ?? null,
    unknownDeviceAlertEnabled: Boolean(doc.unknownDeviceAlertEnabled),
    updatedAt: doc.updatedAt.toISOString()
  };
}

// 2. blocked_users
const blockedUserSchema = new Schema(
  {
    blockerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    blockedId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, maxlength: 200, default: null }
  },
  { collection: "blocked_users", timestamps: { createdAt: true, updatedAt: false } }
);
blockedUserSchema.index({ blockerId: 1, blockedId: 1 }, { unique: true });
blockedUserSchema.index({ blockedId: 1 });

export type BlockedUserType = InferSchemaType<typeof blockedUserSchema>;
export const BlockedUserModel =
  (mongoose.models.BlockedUser as mongoose.Model<BlockedUserType> | undefined) ??
  mongoose.model<BlockedUserType>("BlockedUser", blockedUserSchema);

// 3. user_reports (minimized metadata; never stores plaintext messages)
const userReportSchema = new Schema(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reportedUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, maxlength: 500, default: null },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", default: null },
    status: {
      type: String,
      enum: ["pending", "reviewed", "dismissed", "actioned"],
      default: "pending"
    }
  },
  { collection: "user_reports", timestamps: { createdAt: true, updatedAt: true } }
);
userReportSchema.index({ reporterId: 1, reportedUserId: 1, createdAt: -1 });
userReportSchema.index({ status: 1, createdAt: -1 });

export type UserReportType = InferSchemaType<typeof userReportSchema>;
export type UserReportDocument = HydratedDocument<UserReportType>;
export const UserReportModel =
  (mongoose.models.UserReport as mongoose.Model<UserReportType> | undefined) ??
  mongoose.model<UserReportType>("UserReport", userReportSchema);

export function toUserReportDTO(doc: UserReportDocument): UserReportDTO {
  return {
    id: doc._id.toString(),
    reporterId: doc.reporterId.toString(),
    reportedUserId: doc.reportedUserId.toString(),
    reason: doc.reason,
    conversationId: doc.conversationId ? doc.conversationId.toString() : null,
    status: doc.status,
    createdAt: doc.createdAt.toISOString()
  };
}

// 4. device_security_events (no private keys, tokens, passwords, or plaintext)
const deviceSecurityEventSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    deviceId: { type: String, default: null },
    eventType: { type: String, enum: DEVICE_SECURITY_EVENT_TYPES, required: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    actorDeviceId: { type: String, default: null },
    metadata: { type: Schema.Types.Mixed, default: {} }
  },
  { collection: "device_security_events", timestamps: { createdAt: true, updatedAt: false } }
);
deviceSecurityEventSchema.index({ userId: 1, createdAt: -1 });
deviceSecurityEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 }); // 180d retention

export type DeviceSecurityEventTypeSchema = InferSchemaType<typeof deviceSecurityEventSchema>;
export type DeviceSecurityEventDocument = HydratedDocument<DeviceSecurityEventTypeSchema>;
export const DeviceSecurityEventModel =
  (mongoose.models.DeviceSecurityEvent as mongoose.Model<DeviceSecurityEventTypeSchema> | undefined) ??
  mongoose.model<DeviceSecurityEventTypeSchema>("DeviceSecurityEvent", deviceSecurityEventSchema);

export function toDeviceSecurityEventDTO(doc: DeviceSecurityEventDocument): DeviceSecurityEventDTO {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    deviceId: doc.deviceId ?? null,
    eventType: doc.eventType,
    actorUserId: doc.actorUserId ? doc.actorUserId.toString() : null,
    actorDeviceId: doc.actorDeviceId ?? null,
    metadata: (doc.metadata ?? {}) as Record<string, string | number | boolean | null>,
    createdAt: doc.createdAt.toISOString()
  };
}

// 5. privacy_audit_logs (minimal compliance trail; no unnecessary PII or secrets)
const privacyAuditLogSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true, maxlength: 80 },
    targetId: { type: String, default: null, maxlength: 128 },
    outcome: { type: String, enum: ["success", "denied"], default: "success" },
    metadata: { type: Schema.Types.Mixed, default: {} }
  },
  { collection: "privacy_audit_logs", timestamps: { createdAt: true, updatedAt: false } }
);
privacyAuditLogSchema.index({ userId: 1, createdAt: -1 });
privacyAuditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 }); // 1y retention

export type PrivacyAuditLogType = InferSchemaType<typeof privacyAuditLogSchema>;
export const PrivacyAuditLogModel =
  (mongoose.models.PrivacyAuditLog as mongoose.Model<PrivacyAuditLogType> | undefined) ??
  mongoose.model<PrivacyAuditLogType>("PrivacyAuditLog", privacyAuditLogSchema);

// 6. account_deletion_requests
const accountDeletionRequestSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["pending", "completed", "failed"], default: "pending" },
    requestedAt: { type: Date, default: () => new Date(), required: true },
    logicalDeletedAt: { type: Date, default: null },
    purgeAfter: { type: Date, required: true },
    backupRetentionDays: { type: Number, required: true },
    revokedSessionsCount: { type: Number, default: 0 },
    revokedDevicesCount: { type: Number, default: 0 },
    deletedMediaObjectsCount: { type: Number, default: 0 },
    backupPurgedAt: { type: Date, default: null },
    backupPurgeNote: { type: String, maxlength: 300, default: null },
    reason: { type: String, maxlength: 240, default: null }
  },
  { collection: "account_deletion_requests", timestamps: true }
);
accountDeletionRequestSchema.index({ userId: 1, requestedAt: -1 });
accountDeletionRequestSchema.index({ status: 1, purgeAfter: 1, backupPurgedAt: 1 });

export type AccountDeletionRequestType = InferSchemaType<typeof accountDeletionRequestSchema>;
export type AccountDeletionRequestDocument = HydratedDocument<AccountDeletionRequestType>;
export const AccountDeletionRequestModel =
  (mongoose.models.AccountDeletionRequest as mongoose.Model<AccountDeletionRequestType> | undefined) ??
  mongoose.model<AccountDeletionRequestType>("AccountDeletionRequest", accountDeletionRequestSchema);

export function toAccountDeletionStatusDTO(doc: AccountDeletionRequestDocument): AccountDeletionStatusDTO {
  return {
    id: doc._id.toString(),
    status: doc.status,
    requestedAt: doc.requestedAt.toISOString(),
    logicalDeletedAt: doc.logicalDeletedAt ? doc.logicalDeletedAt.toISOString() : null,
    purgeAfter: doc.purgeAfter.toISOString(),
    backupRetentionDays: doc.backupRetentionDays,
    revokedSessionsCount: doc.revokedSessionsCount,
    revokedDevicesCount: doc.revokedDevicesCount,
    deletedMediaObjectsCount: doc.deletedMediaObjectsCount,
    policySummary: `Account credentials, active sessions, Signal keys, MLS key packages, and live encrypted media objects are removed immediately upon logical deletion. Encrypted database backups expire automatically within ${doc.backupRetentionDays} days (on or before ${doc.purgeAfter.toISOString()}). Minimal non-sensitive audit evidence is retained per security policy.`
  };
}
