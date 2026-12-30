import crypto from "node:crypto";
import mongoose from "mongoose";
import { SOCKET_EVENTS } from "@narayan-chat/shared";
import { env } from "../../config/env.js";
import { hashPassword, verifyPassword } from "../../utils/crypto.js";
import { AppError } from "../../utils/errors.js";
import { disconnectDeviceSockets, emitCallEventToDevices, emitGroupEvent, emitSecurityEventToUser, emitSignalSessionReset } from "../../sockets/index.js";
import { SessionModel } from "../auth/session.model.js";
import { CallModel } from "../calls/call.model.js";
import { terminateCallsForRevokedDevice } from "../calls/calls.service.js";
import { ConversationModel } from "../conversations/conversation.model.js";
import { DeviceModel } from "../devices/device.model.js";
import { GroupDeviceModel, GroupKeyPackageModel, GroupMemberModel } from "../groups/group.models.js";
import { revokeDeviceFromGroups } from "../groups/groups.service.js";
import { IdentityKeyModel } from "../keys/identityKey.model.js";
import { PreKeyModel } from "../keys/preKey.model.js";
import { revokeDeviceKeys } from "../keys/keys.service.js";
import { AttachmentModel } from "../media/attachment.model.js";
import { deleteStoredObject } from "../media/minio.service.js";
import { MessageModel } from "../messages/message.model.js";
import { UserModel, toPublicUserDTO } from "../users/user.model.js";
import { AccountDeletionRequestModel, BlockedUserModel, DeviceSecurityEventModel, toAccountDeletionStatusDTO, toDeviceSecurityEventDTO } from "./privacy.models.js";
import { getOrCreatePrivacySettings, recordPrivacyAuditLog, recordSecurityEvent } from "./privacy.service.js";
function inferDeviceType(deviceId, deviceName) {
    const combined = `${deviceId} ${deviceName}`.toLowerCase();
    if (combined.includes("android") || combined.includes("pixel") || combined.includes("phone") || combined.includes("mobile")) {
        return "android";
    }
    if (combined.includes("web") || combined.includes("browser") || combined.includes("chrome") || combined.includes("firefox") || combined.includes("safari")) {
        return "web";
    }
    if (combined.includes("desktop") || combined.includes("windows") || combined.includes("linux") || combined.includes("mac")) {
        return "desktop";
    }
    return "unknown";
}
export async function listLinkedDevicesSecurity(userId, currentDeviceId) {
    const [devices, keys, activeSessions] = await Promise.all([
        DeviceModel.find({ userId }).sort({ lastSeen: -1 }),
        IdentityKeyModel.find({ userId }).select("deviceId identityCommitment revoked").lean(),
        SessionModel.aggregate([
            {
                $match: {
                    userId: new mongoose.Types.ObjectId(userId),
                    revokedAt: null,
                    expiresAt: { $gt: new Date() }
                }
            },
            { $group: { _id: "$deviceId", count: { $sum: 1 } } }
        ])
    ]);
    const keyByDevice = new Map(keys.map((k) => [k.deviceId, k]));
    const sessionCountByDevice = new Map(activeSessions.map((s) => [s._id, s.count]));
    const recentThresholdMs = Date.now() - 24 * 60 * 60 * 1000;
    return devices.map((device) => {
        const keyInfo = keyByDevice.get(device.deviceId);
        const hasSignalKeys = Boolean(keyInfo && !keyInfo.revoked);
        const isNewUnverified = !device.revoked &&
            !hasSignalKeys &&
            device.deviceId !== currentDeviceId &&
            device.createdAt.getTime() >= recentThresholdMs;
        return {
            id: device._id.toString(),
            deviceId: device.deviceId,
            deviceName: device.deviceName,
            deviceType: inferDeviceType(device.deviceId, device.deviceName),
            lastSeen: device.lastSeen.toISOString(),
            revoked: device.revoked,
            revokedAt: device.revokedAt ? device.revokedAt.toISOString() : null,
            hasSignalKeys,
            identityCommitment: keyInfo?.identityCommitment ?? null,
            activeSessionsCount: sessionCountByDevice.get(device.deviceId) ?? 0,
            isCurrentDevice: device.deviceId === currentDeviceId,
            unknownDeviceWarning: isNewUnverified,
            createdAt: device.createdAt.toISOString()
        };
    });
}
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
export async function revokeDeviceComplete(userId, actorDeviceId, targetIdOrDeviceId) {
    const filter = mongoose.isValidObjectId(targetIdOrDeviceId)
        ? { _id: targetIdOrDeviceId, userId }
        : { deviceId: targetIdOrDeviceId, userId };
    const device = await DeviceModel.findOne(filter);
    if (!device) {
        throw new AppError(404, "DEVICE_NOT_FOUND", "Device not found");
    }
    const now = new Date();
    if (!device.revoked) {
        device.revoked = true;
        device.revokedAt = now;
        await device.save();
    }
    const [sessionResult, , groupNotifications, callNotifications] = await Promise.all([
        SessionModel.updateMany({ userId, deviceDocId: device._id, revokedAt: null }, { $set: { revokedAt: now } }),
        revokeDeviceKeys(userId, device._id.toString(), device.deviceId),
        revokeDeviceFromGroups(userId, device.deviceId),
        terminateCallsForRevokedDevice(userId, device.deviceId)
    ]);
    for (const notice of groupNotifications) {
        emitGroupEvent(notice.notifyTargets, notice.event);
    }
    for (const callNotice of callNotifications) {
        const payload = {
            callId: callNotice.call.id,
            conversationId: callNotice.call.conversationId,
            fromUserId: userId,
            fromDeviceId: device.deviceId,
            signalId: `revoked:${callNotice.call.id}:${device.deviceId}`,
            signalSeq: 1,
            sentAt: now.toISOString(),
            call: callNotice.call,
            reason: "device_revoked"
        };
        emitCallEventToDevices(callNotice.targets, SOCKET_EVENTS.CALL_END, payload);
    }
    // Notify private chat peers so their clients reset Signal sessions for the revoked device
    const privateConvs = await ConversationModel.find({
        type: "private",
        participants: userId
    })
        .select("participants")
        .lean();
    const peerIds = new Set();
    for (const conv of privateConvs) {
        for (const p of conv.participants) {
            const pid = p.toString();
            if (pid !== userId)
                peerIds.add(pid);
        }
    }
    emitSignalSessionReset(Array.from(peerIds), {
        userId,
        revokedDeviceId: device.deviceId,
        reason: "device_revoked",
        occurredAt: now.toISOString()
    });
    const eventType = actorDeviceId === device.deviceId ? "device_revoked" : "remote_logout";
    const secEvent = await recordSecurityEvent({
        userId,
        deviceId: device.deviceId,
        eventType,
        actorUserId: userId,
        actorDeviceId,
        metadata: {
            revokedSessionsCount: sessionResult.modifiedCount,
            mlsGroupsAffected: groupNotifications.length,
            callsTerminated: callNotifications.length
        }
    });
    await recordPrivacyAuditLog({
        userId,
        action: eventType === "remote_logout" ? "device.remote_logout" : "device.revoke",
        targetId: device.deviceId
    });
    if (groupNotifications.length > 0) {
        await recordSecurityEvent({
            userId,
            deviceId: device.deviceId,
            eventType: "mls_device_removed",
            actorUserId: userId,
            actorDeviceId,
            metadata: { groupsCount: groupNotifications.length }
        });
    }
    emitSecurityEventToUser(userId, secEvent);
    disconnectDeviceSockets(userId, device.deviceId);
    return {
        deviceId: device.deviceId,
        revokedSessionsCount: sessionResult.modifiedCount,
        mlsGroupsAffected: groupNotifications.length,
        callsTerminated: callNotifications.length
    };
}
export async function listSecurityEvents(userId, options) {
    const filter = { userId };
    if (options.cursor) {
        filter.createdAt = { $lt: new Date(options.cursor) };
    }
    const docs = await DeviceSecurityEventModel.find(filter)
        .sort({ createdAt: -1 })
        .limit(options.limit + 1);
    const hasMore = docs.length > options.limit;
    const page = hasMore ? docs.slice(0, options.limit) : docs;
    const nextCursor = hasMore ? (page[page.length - 1]?.createdAt.toISOString() ?? null) : null;
    return {
        events: page.map(toDeviceSecurityEventDTO),
        nextCursor,
        hasMore
    };
}
export async function getSecurityDashboard(userId) {
    const [privacySettings, blockedUsersCount, activeDevicesCount, revokedDevicesCount, recentSecurityEventsCount, latestDeletion] = await Promise.all([
        getOrCreatePrivacySettings(userId),
        BlockedUserModel.countDocuments({ blockerId: userId }),
        DeviceModel.countDocuments({ userId, revoked: false }),
        DeviceModel.countDocuments({ userId, revoked: true }),
        DeviceSecurityEventModel.countDocuments({
            userId,
            createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
        }),
        AccountDeletionRequestModel.findOne({ userId }).sort({ requestedAt: -1 })
    ]);
    return {
        privacySettings,
        blockedUsersCount,
        activeDevicesCount,
        revokedDevicesCount,
        recentSecurityEventsCount,
        pendingDeletion: latestDeletion ? toAccountDeletionStatusDTO(latestDeletion) : null
    };
}
/**
 * Exports user account data while strictly guaranteeing zero leakage of private keys,
 * passwordHash, refresh tokens, or plaintext messages (server only possesses ciphertext).
 */
export async function exportAccountData(userId, actorDeviceId, input) {
    const user = await UserModel.findById(userId);
    if (!user || user.status !== "active") {
        throw new AppError(404, "USER_NOT_FOUND", "Active account not found");
    }
    const [privacySettings, devices, identityKeys, blocks, conversations, groupMemberships, messages, calls, events] = await Promise.all([
        getOrCreatePrivacySettings(userId),
        DeviceModel.find({ userId }).sort({ createdAt: 1 }),
        IdentityKeyModel.find({ userId }).select("deviceId identityCommitment").lean(),
        BlockedUserModel.find({ blockerId: userId }).select("blockedId").lean(),
        ConversationModel.find({ participants: userId }).sort({ createdAt: 1 }),
        GroupMemberModel.find({ userId }).sort({ createdAt: 1 }).lean(),
        input.includeEncryptedMessages
            ? MessageModel.find({ senderId: userId }).sort({ createdAt: -1 }).limit(1000)
            : Promise.resolve([]),
        input.includeCalls
            ? CallModel.find({ $or: [{ callerId: userId }, { calleeId: userId }] })
                .sort({ startedAt: -1 })
                .limit(500)
            : Promise.resolve([]),
        DeviceSecurityEventModel.find({ userId }).sort({ createdAt: -1 }).limit(200)
    ]);
    const commitByDevice = new Map(identityKeys.map((k) => [k.deviceId, k.identityCommitment]));
    await Promise.all([
        recordSecurityEvent({
            userId,
            deviceId: actorDeviceId,
            eventType: "account_exported",
            actorUserId: userId,
            actorDeviceId,
            metadata: {
                includeEncryptedMessages: input.includeEncryptedMessages,
                includeCalls: input.includeCalls
            }
        }),
        recordPrivacyAuditLog({
            userId,
            action: "account.export"
        })
    ]);
    return {
        exportedAt: new Date().toISOString(),
        schemaVersion: 1,
        attestations: {
            containsPrivateKeys: false,
            containsPlaintextMessages: false,
            containsPasswordHash: false,
            containsRefreshTokens: false
        },
        profile: toPublicUserDTO(user),
        privacySettings,
        devices: devices.map((d) => ({
            deviceId: d.deviceId,
            deviceName: d.deviceName,
            deviceType: inferDeviceType(d.deviceId, d.deviceName),
            revoked: d.revoked,
            lastSeen: d.lastSeen.toISOString(),
            createdAt: d.createdAt.toISOString(),
            identityCommitment: commitByDevice.get(d.deviceId) ?? null
        })),
        blockedUserIds: blocks.map((b) => b.blockedId.toString()),
        conversations: conversations.map((c) => ({
            id: c._id.toString(),
            type: c.type,
            participants: c.participants.map((p) => p.toString()),
            createdAt: c.createdAt.toISOString(),
            lastMessageAt: c.lastMessageAt ? c.lastMessageAt.toISOString() : null
        })),
        groups: groupMemberships.map((g) => ({
            groupId: g.groupId.toString(),
            role: g.role,
            status: g.status,
            joinedAtEpoch: g.joinedAtEpoch,
            removedInEpoch: g.removedInEpoch ?? null
        })),
        encryptedMessages: messages.map((m) => ({
            id: m._id.toString(),
            conversationId: m.conversationId.toString(),
            senderId: m.senderId.toString(),
            senderDeviceId: m.senderDeviceId,
            type: m.type,
            protocolVersion: m.protocolVersion,
            ciphertext: m.ciphertext,
            createdAt: m.createdAt.toISOString(),
            expiresAt: m.expiresAt ? m.expiresAt.toISOString() : null
        })),
        calls: calls.map((c) => ({
            id: c._id.toString(),
            conversationId: c.conversationId.toString(),
            callerId: c.callerId.toString(),
            calleeId: c.calleeId.toString(),
            type: c.type,
            status: c.status,
            durationSeconds: c.durationSeconds ?? 0,
            startedAt: c.startedAt.toISOString(),
            endedAt: c.endedAt ? c.endedAt.toISOString() : null
        })),
        securityEvents: events.map(toDeviceSecurityEventDTO)
    };
}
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
export async function deleteAccount(userId, actorDeviceId, input) {
    const user = await UserModel.findById(userId).select("+passwordHash");
    if (!user || user.status !== "active") {
        throw new AppError(404, "USER_NOT_FOUND", "Active account not found");
    }
    if (user.username !== input.confirmUsername) {
        throw new AppError(400, "CONFIRMATION_MISMATCH", "confirmUsername does not match your username");
    }
    const passwordValid = await verifyPassword(user.passwordHash, input.password);
    if (!passwordValid) {
        await recordPrivacyAuditLog({
            userId,
            action: "account.delete",
            outcome: "denied",
            metadata: { reason: "invalid_password" }
        });
        throw new AppError(401, "INVALID_CREDENTIALS", "Password confirmation failed");
    }
    const now = new Date();
    const backupRetentionDays = env.BACKUP_RETENTION_DAYS;
    const purgeAfter = new Date(now.getTime() + backupRetentionDays * 24 * 60 * 60 * 1000);
    const devices = await DeviceModel.find({ userId });
    // Terminate active calls and MLS group memberships for every device
    let revokedDevicesCount = 0;
    for (const device of devices) {
        if (!device.revoked) {
            device.revoked = true;
            device.revokedAt = now;
            await device.save();
            revokedDevicesCount += 1;
        }
        const [groupNotices, callNotices] = await Promise.all([
            revokeDeviceFromGroups(userId, device.deviceId),
            terminateCallsForRevokedDevice(userId, device.deviceId)
        ]);
        for (const notice of groupNotices) {
            emitGroupEvent(notice.notifyTargets, notice.event);
        }
        for (const callNotice of callNotices) {
            emitCallEventToDevices(callNotice.targets, SOCKET_EVENTS.CALL_END, {
                callId: callNotice.call.id,
                conversationId: callNotice.call.conversationId,
                fromUserId: userId,
                fromDeviceId: device.deviceId,
                signalId: `account-deleted:${callNotice.call.id}:${device.deviceId}`,
                signalSeq: 1,
                sentAt: now.toISOString(),
                call: callNotice.call,
                reason: "device_revoked"
            });
        }
    }
    // Revoke all sessions, remove Signal prekeys/identity keys, remove unused MLS key packages
    const [sessionRes] = await Promise.all([
        SessionModel.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: now } }),
        PreKeyModel.deleteMany({ userId }),
        IdentityKeyModel.deleteMany({ userId }),
        GroupKeyPackageModel.deleteMany({ userId }),
        GroupDeviceModel.updateMany({ userId, status: "active" }, { $set: { status: "revoked" } }),
        BlockedUserModel.deleteMany({ $or: [{ blockerId: userId }, { blockedId: userId }] })
    ]);
    // Delete owned encrypted media objects from S3/RustFS via durable cleanup outbox
    const { enqueueMediaCleanupJob } = await import("./cleanup.service.js");
    const { MediaCleanupOutboxModel } = await import("./cleanup.models.js");
    const ownedAttachments = await AttachmentModel.find({ ownerId: userId, status: { $ne: "deleted" } });
    let deletedMediaObjectsCount = 0;
    for (const att of ownedAttachments) {
        await enqueueMediaCleanupJob({
            userId,
            attachmentId: att._id.toString(),
            storageKey: att.storageKey
        });
        try {
            await deleteStoredObject(att.storageKey);
            deletedMediaObjectsCount += 1;
            await MediaCleanupOutboxModel.updateOne({ storageKey: att.storageKey }, { $set: { status: "completed", completedAt: now, attempts: 1, lastError: null } });
        }
        catch (err) {
            // Durable outbox retains this job in "retrying" state for automated maintenance sweeps
            await MediaCleanupOutboxModel.updateOne({ storageKey: att.storageKey }, {
                $set: {
                    status: "retrying",
                    lastError: (err instanceof Error ? err.message : String(err)).slice(0, 256),
                    nextAttemptAt: new Date(now.getTime() + 30_000)
                },
                $inc: { attempts: 1 }
            });
        }
        att.status = "deleted";
        att.deletedAt = now;
        await att.save();
    }
    // Anonymize user document & replace password with unreachable random Argon2id hash
    const tombstoneSuffix = crypto.randomBytes(8).toString("hex");
    user.status = "deleted";
    user.username = `deleted_${tombstoneSuffix}`;
    user.displayName = "Deleted User";
    user.email = null;
    user.avatar = null;
    user.bio = "";
    user.passwordHash = await hashPassword(crypto.randomBytes(48).toString("base64url"));
    await user.save();
    const deletionRequest = await AccountDeletionRequestModel.create({
        userId,
        status: "completed",
        requestedAt: now,
        logicalDeletedAt: now,
        purgeAfter,
        backupRetentionDays,
        revokedSessionsCount: sessionRes.modifiedCount,
        revokedDevicesCount,
        deletedMediaObjectsCount,
        reason: input.reason ?? null
    });
    await Promise.all([
        recordSecurityEvent({
            userId,
            deviceId: actorDeviceId,
            eventType: "account_deleted",
            actorUserId: userId,
            actorDeviceId,
            metadata: {
                revokedSessionsCount: sessionRes.modifiedCount,
                revokedDevicesCount,
                deletedMediaObjectsCount,
                backupRetentionDays
            }
        }),
        recordPrivacyAuditLog({
            userId,
            action: "account.delete",
            metadata: {
                logicalDeleted: true,
                backupRetentionDays
            }
        })
    ]);
    // Disconnect EVERY device socket immediately
    for (const device of devices) {
        disconnectDeviceSockets(userId, device.deviceId);
    }
    return toAccountDeletionStatusDTO(deletionRequest);
}
//# sourceMappingURL=security.service.js.map