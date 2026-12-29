import type {
  BlockedUserDTO,
  DeviceSecurityEventDTO,
  DeviceSecurityEventType,
  PrivacySettingsDTO,
  ReportReason,
  UpdatePrivacySettingsInput,
  UserReportDTO
} from "@narayan-chat/shared";
import { AppError } from "../../utils/errors.js";
import { ConversationModel } from "../conversations/conversation.model.js";
import { assertValidObjectId } from "../conversations/conversations.service.js";
import { UserModel } from "../users/user.model.js";
import {
  BlockedUserModel,
  DeviceSecurityEventModel,
  PrivacyAuditLogModel,
  PrivacySettingsModel,
  UserReportModel,
  toDeviceSecurityEventDTO,
  toPrivacySettingsDTO,
  toUserReportDTO
} from "./privacy.models.js";

const FORBIDDEN_LOG_KEYS = new Set([
  "privateKey",
  "password",
  "passwordHash",
  "refreshToken",
  "accessToken",
  "plaintext",
  "ciphertext",
  "key",
  "noncePrefix",
  "staticAuthSecret"
]);

function sanitizeMetadata(
  raw: Record<string, string | number | boolean | null | undefined> = {}
): Record<string, string | number | boolean | null> {
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (FORBIDDEN_LOG_KEYS.has(k) || v === undefined) continue;
    clean[k] = typeof v === "string" ? v.slice(0, 128) : v;
  }
  return clean;
}

export async function recordSecurityEvent(params: {
  userId: string;
  eventType: DeviceSecurityEventType;
  deviceId?: string | null;
  actorUserId?: string | null;
  actorDeviceId?: string | null;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}): Promise<DeviceSecurityEventDTO> {
  const doc = await DeviceSecurityEventModel.create({
    userId: params.userId,
    deviceId: params.deviceId ?? null,
    eventType: params.eventType,
    actorUserId: params.actorUserId ?? null,
    actorDeviceId: params.actorDeviceId ?? null,
    metadata: sanitizeMetadata(params.metadata)
  });
  return toDeviceSecurityEventDTO(doc);
}

export async function recordPrivacyAuditLog(params: {
  userId: string;
  action: string;
  targetId?: string | null;
  outcome?: "success" | "denied";
  metadata?: Record<string, string | number | boolean | null | undefined>;
}): Promise<void> {
  await PrivacyAuditLogModel.create({
    userId: params.userId,
    action: params.action,
    targetId: params.targetId ?? null,
    outcome: params.outcome ?? "success",
    metadata: sanitizeMetadata(params.metadata)
  });
}

export async function getOrCreatePrivacySettings(userId: string): Promise<PrivacySettingsDTO> {
  let doc = await PrivacySettingsModel.findOne({ userId });
  if (!doc) {
    try {
      doc = await PrivacySettingsModel.create({ userId });
    } catch {
      doc = await PrivacySettingsModel.findOne({ userId });
    }
  }
  if (!doc) {
    throw new AppError(500, "PRIVACY_SETTINGS_ERROR", "Unable to load privacy settings");
  }
  return toPrivacySettingsDTO(doc);
}

export async function updatePrivacySettings(
  userId: string,
  actorDeviceId: string,
  input: UpdatePrivacySettingsInput
): Promise<PrivacySettingsDTO> {
  const doc = await PrivacySettingsModel.findOneAndUpdate(
    { userId },
    { $set: input },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );

  await Promise.all([
    recordSecurityEvent({
      userId,
      deviceId: actorDeviceId,
      eventType: "privacy_updated",
      actorUserId: userId,
      actorDeviceId,
      metadata: { fields: Object.keys(input).sort().join(",") }
    }),
    recordPrivacyAuditLog({
      userId,
      action: "privacy.settings.update",
      metadata: { fields: Object.keys(input).sort().join(",") }
    })
  ]);

  return toPrivacySettingsDTO(doc);
}

export async function isBlockedEitherWay(userA: string, userB: string): Promise<boolean> {
  if (userA === userB) return false;
  const hit = await BlockedUserModel.findOne({
    $or: [
      { blockerId: userA, blockedId: userB },
      { blockerId: userB, blockedId: userA }
    ]
  })
    .select("_id")
    .lean();
  return Boolean(hit);
}

export async function getUsersWhoBlocked(userId: string): Promise<Set<string>> {
  const docs = await BlockedUserModel.find({ blockedId: userId }).select("blockerId").lean();
  return new Set(docs.map((d) => d.blockerId.toString()));
}

export async function blockUser(
  blockerId: string,
  blockerDeviceId: string,
  targetUserId: string,
  reason?: string
): Promise<BlockedUserDTO> {
  assertValidObjectId(targetUserId, "userId");
  if (blockerId === targetUserId) {
    throw new AppError(400, "INVALID_TARGET", "You cannot block yourself");
  }

  const target = await UserModel.findById(targetUserId).select("_id username displayName status").lean();
  if (!target || target.status !== "active") {
    throw new AppError(404, "USER_NOT_FOUND", "User not found");
  }

  const existing = await BlockedUserModel.findOneAndUpdate(
    { blockerId, blockedId: targetUserId },
    { $set: { reason: reason ?? null } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  await Promise.all([
    recordSecurityEvent({
      userId: blockerId,
      deviceId: blockerDeviceId,
      eventType: "user_blocked",
      actorUserId: blockerId,
      actorDeviceId: blockerDeviceId,
      metadata: { targetUserId }
    }),
    recordPrivacyAuditLog({
      userId: blockerId,
      action: "user.block",
      targetId: targetUserId
    })
  ]);

  return {
    userId: target._id.toString(),
    username: target.username,
    displayName: target.displayName,
    blockedAt: existing.createdAt.toISOString()
  };
}

export async function unblockUser(
  blockerId: string,
  blockerDeviceId: string,
  targetUserId: string
): Promise<void> {
  assertValidObjectId(targetUserId, "userId");
  const deleted = await BlockedUserModel.findOneAndDelete({ blockerId, blockedId: targetUserId });
  if (!deleted) {
    return; // Idempotent unblock
  }

  await Promise.all([
    recordSecurityEvent({
      userId: blockerId,
      deviceId: blockerDeviceId,
      eventType: "user_unblocked",
      actorUserId: blockerId,
      actorDeviceId: blockerDeviceId,
      metadata: { targetUserId }
    }),
    recordPrivacyAuditLog({
      userId: blockerId,
      action: "user.unblock",
      targetId: targetUserId
    })
  ]);
}

export async function listBlockedUsers(blockerId: string): Promise<BlockedUserDTO[]> {
  const blocks = await BlockedUserModel.find({ blockerId }).sort({ createdAt: -1 }).lean();
  if (blocks.length === 0) return [];
  const users = await UserModel.find({ _id: { $in: blocks.map((b) => b.blockedId) } })
    .select("_id username displayName")
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  return blocks
    .map((b) => {
      const u = userMap.get(b.blockedId.toString());
      if (!u) return null;
      return {
        userId: u._id.toString(),
        username: u.username,
        displayName: u.displayName,
        blockedAt: b.createdAt.toISOString()
      };
    })
    .filter((v): v is BlockedUserDTO => v !== null);
}

export async function reportUser(
  reporterId: string,
  reporterDeviceId: string,
  reportedUserId: string,
  input: { reason: ReportReason; details?: string; conversationId?: string }
): Promise<UserReportDTO> {
  assertValidObjectId(reportedUserId, "userId");
  if (reporterId === reportedUserId) {
    throw new AppError(400, "INVALID_TARGET", "You cannot report yourself");
  }
  const target = await UserModel.findOne({ _id: reportedUserId, status: "active" }).select("_id").lean();
  if (!target) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found");
  }
  if (input.conversationId) {
    assertValidObjectId(input.conversationId, "conversationId");
  }

  const report = await UserReportModel.create({
    reporterId,
    reportedUserId,
    reason: input.reason,
    details: input.details ?? null,
    conversationId: input.conversationId ?? null,
    status: "pending"
  });

  await Promise.all([
    recordSecurityEvent({
      userId: reporterId,
      deviceId: reporterDeviceId,
      eventType: "user_reported",
      actorUserId: reporterId,
      actorDeviceId: reporterDeviceId,
      metadata: { targetUserId: reportedUserId, reason: input.reason }
    }),
    recordPrivacyAuditLog({
      userId: reporterId,
      action: "user.report",
      targetId: reportedUserId,
      metadata: { reason: input.reason }
    })
  ]);

  return toUserReportDTO(report);
}

export async function areContacts(userA: string, userB: string): Promise<boolean> {
  if (userA === userB) return true;
  const key = [userA, userB].sort().join(":");
  const conv = await ConversationModel.findOne({ type: "private", participantKey: key })
    .select("_id")
    .lean();
  return Boolean(conv);
}

export async function applyProfilePrivacy<T extends { id: string; avatar: string | null }>(
  viewerUserId: string,
  profile: T
): Promise<T> {
  if (viewerUserId === profile.id) return profile;
  const settings = await getOrCreatePrivacySettings(profile.id);
  if (settings.profilePhotoVisibility === "nobody") {
    return { ...profile, avatar: null };
  }
  if (settings.profilePhotoVisibility === "contacts") {
    const contact = await areContacts(viewerUserId, profile.id);
    if (!contact) {
      return { ...profile, avatar: null };
    }
  }
  return profile;
}
