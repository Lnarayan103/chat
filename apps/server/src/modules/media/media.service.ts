import crypto from "node:crypto";
import {
  MEDIA_SIZE_LIMITS_BYTES,
  type AttachmentRecordDTO,
  type CompleteMediaUploadInput,
  type MediaDownloadUrlResponse,
  type MediaUploadUrlResponse,
  type RequestMediaUploadUrlInput
} from "@narayan-chat/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/errors.js";
import {
  assertValidObjectId,
  ensureConversationMembership
} from "../conversations/conversations.service.js";
import { GroupDeviceModel, GroupMemberModel } from "../groups/group.models.js";
import { AttachmentModel, toAttachmentRecordDTO, type AttachmentDocument } from "./attachment.model.js";
import {
  computeStoredObjectSha256,
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  deleteStoredObject,
  ensureMediaBucket,
  statStoredObject
} from "./minio.service.js";

// Allow overhead for NCMC header + 16-byte GCM tags + 4-byte chunk lengths on chunked files
const ENCRYPTION_OVERHEAD_ALLOWANCE = 1024 * 1024; // 1 MiB max overhead

async function ensureGroupDeviceAccess(groupId: string, userId: string, deviceId: string): Promise<void> {
  assertValidObjectId(groupId, "groupId");
  const [member, device] = await Promise.all([
    GroupMemberModel.findOne({ groupId, userId, status: "active" }).select("role").lean(),
    GroupDeviceModel.findOne({ groupId, userId, deviceId, status: "active" }).select("_id").lean()
  ]);
  if (!member || !device) {
    throw new AppError(403, "FORBIDDEN", "Active group membership is required to access this media");
  }
}

async function ensureAttachmentReadAccess(
  attachment: AttachmentDocument,
  userId: string,
  deviceId: string
): Promise<void> {
  if (attachment.scope === "private" && attachment.conversationId) {
    await ensureConversationMembership(attachment.conversationId.toString(), userId);
    return;
  }
  if (attachment.scope === "group" && attachment.groupId) {
    await ensureGroupDeviceAccess(attachment.groupId.toString(), userId, deviceId);
    return;
  }
  throw new AppError(403, "FORBIDDEN", "Unauthorized media access");
}

export async function requestMediaUploadUrl(
  ownerId: string,
  ownerDeviceId: string,
  input: RequestMediaUploadUrlInput
): Promise<MediaUploadUrlResponse> {
  const maxAllowed = MEDIA_SIZE_LIMITS_BYTES[input.category] + ENCRYPTION_OVERHEAD_ALLOWANCE;
  if (input.encryptedSize > maxAllowed) {
    throw new AppError(
      413,
      "FILE_TOO_LARGE",
      `Encrypted payload exceeds maximum allowed size for category "${input.category}"`
    );
  }

  if (input.scope === "private" && input.conversationId) {
    await ensureConversationMembership(input.conversationId, ownerId);
  } else if (input.scope === "group" && input.groupId) {
    await ensureGroupDeviceAccess(input.groupId, ownerId, ownerDeviceId);
  }

  const expirySeconds = env.MINIO_PRESIGN_EXPIRY_SECONDS;
  const uploadExpiresAt = new Date(Date.now() + expirySeconds * 1000);

  // Resume interrupted uploads idempotently by (ownerId, clientUploadId)
  const existing = await AttachmentModel.findOne({ ownerId, clientUploadId: input.clientUploadId });
  if (existing) {
    if (existing.status === "deleted") {
      throw new AppError(409, "UPLOAD_ID_DELETED", "This clientUploadId was already deleted");
    }
    if (
      existing.category !== input.category ||
      existing.ciphertextSha256 !== input.ciphertextSha256 ||
      existing.size !== input.encryptedSize
    ) {
      throw new AppError(
        409,
        "UPLOAD_ID_CONFLICT",
        "clientUploadId was already registered with different encrypted content metadata"
      );
    }

    existing.uploadExpiresAt = uploadExpiresAt;
    await existing.save();

    const uploadUrl = await createPresignedUploadUrl(existing.storageKey, expirySeconds);
    return {
      attachment: toAttachmentRecordDTO(existing),
      uploadUrl,
      expiresInSeconds: expirySeconds,
      method: "PUT",
      requiredHeaders: { "Content-Type": "application/octet-stream" },
      resumed: true
    };
  }

  // Fail fast with 503 before inserting a pending DB row when object storage is offline
  await ensureMediaBucket();

  const storageKey = `${input.category}/${crypto.randomUUID()}`;
  const attachment = await AttachmentModel.create({
    ownerId,
    ownerDeviceId,
    scope: input.scope,
    conversationId: input.scope === "private" ? input.conversationId : null,
    groupId: input.scope === "group" ? input.groupId : null,
    category: input.category,
    clientUploadId: input.clientUploadId,
    storageKey,
    encrypted: true,
    mimeType: "application/octet-stream",
    size: input.encryptedSize,
    ciphertextSha256: input.ciphertextSha256,
    status: "pending",
    uploadExpiresAt
  });

  let uploadUrl: string;
  try {
    uploadUrl = await createPresignedUploadUrl(storageKey, expirySeconds);
  } catch (err) {
    await AttachmentModel.deleteOne({ _id: attachment._id }).catch(() => undefined);
    throw err;
  }

  return {
    attachment: toAttachmentRecordDTO(attachment),
    uploadUrl,
    expiresInSeconds: expirySeconds,
    method: "PUT",
    requiredHeaders: { "Content-Type": "application/octet-stream" },
    resumed: false
  };
}

export async function completeMediaUpload(
  ownerId: string,
  input: CompleteMediaUploadInput,
  requiredCategory?: "voice"
): Promise<AttachmentRecordDTO> {
  assertValidObjectId(input.attachmentId, "attachmentId");

  const attachment = await AttachmentModel.findById(input.attachmentId);
  if (!attachment || attachment.status === "deleted") {
    throw new AppError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found");
  }
  if (attachment.ownerId.toString() !== ownerId) {
    throw new AppError(403, "FORBIDDEN", "Only the uploader can finalize this attachment");
  }
  if (requiredCategory && attachment.category !== requiredCategory) {
    throw new AppError(400, "CATEGORY_MISMATCH", `Expected category "${requiredCategory}"`);
  }

  // Idempotent repeat completion
  if (attachment.status === "ready") {
    return toAttachmentRecordDTO(attachment);
  }

  if (input.ciphertextSha256 && input.ciphertextSha256 !== attachment.ciphertextSha256) {
    throw new AppError(400, "INTEGRITY_MISMATCH", "Declared SHA-256 digest does not match upload session");
  }

  const stat = await statStoredObject(attachment.storageKey);
  if (!stat) {
    throw new AppError(400, "OBJECT_NOT_UPLOADED", "Encrypted object has not been uploaded to storage yet");
  }

  if (stat.size !== attachment.size) {
    await deleteStoredObject(attachment.storageKey).catch(() => undefined);
    throw new AppError(400, "SIZE_MISMATCH", "Uploaded object size does not match declared encrypted size");
  }

  // Refuse plaintext MIME content-types uploaded to MinIO
  const normalizedType = stat.contentType.split(";")[0]?.trim().toLowerCase();
  if (normalizedType !== "application/octet-stream") {
    await deleteStoredObject(attachment.storageKey).catch(() => undefined);
    throw new AppError(
      400,
      "PLAINTEXT_CONTENT_REJECTED",
      "Storage objects must be uploaded as encrypted application/octet-stream ciphertext"
    );
  }

  const actualDigest = await computeStoredObjectSha256(attachment.storageKey);
  if (actualDigest !== attachment.ciphertextSha256) {
    await deleteStoredObject(attachment.storageKey).catch(() => undefined);
    throw new AppError(400, "INTEGRITY_MISMATCH", "Uploaded ciphertext SHA-256 verification failed");
  }

  attachment.status = "ready";
  attachment.completedAt = new Date();
  await attachment.save();

  return toAttachmentRecordDTO(attachment);
}

export async function getAttachmentMetadata(
  attachmentId: string,
  userId: string,
  deviceId: string
): Promise<AttachmentRecordDTO> {
  assertValidObjectId(attachmentId, "attachmentId");

  const attachment = await AttachmentModel.findById(attachmentId);
  if (!attachment || attachment.status === "deleted") {
    throw new AppError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found");
  }

  await ensureAttachmentReadAccess(attachment, userId, deviceId);
  return toAttachmentRecordDTO(attachment);
}

export async function getAttachmentDownloadUrl(
  attachmentId: string,
  userId: string,
  deviceId: string
): Promise<MediaDownloadUrlResponse> {
  assertValidObjectId(attachmentId, "attachmentId");

  const attachment = await AttachmentModel.findById(attachmentId);
  if (!attachment || attachment.status === "deleted") {
    throw new AppError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found");
  }
  if (attachment.status !== "ready") {
    throw new AppError(409, "ATTACHMENT_NOT_READY", "Attachment upload is not complete yet");
  }

  await ensureAttachmentReadAccess(attachment, userId, deviceId);

  const expiresInSeconds = env.MINIO_PRESIGN_EXPIRY_SECONDS;
  const downloadUrl = await createPresignedDownloadUrl(attachment.storageKey, expiresInSeconds);

  return {
    attachment: toAttachmentRecordDTO(attachment),
    downloadUrl,
    expiresInSeconds
  };
}

export async function deleteAttachment(
  attachmentId: string,
  userId: string,
  deviceId: string
): Promise<void> {
  assertValidObjectId(attachmentId, "attachmentId");

  const attachment = await AttachmentModel.findById(attachmentId);
  if (!attachment || attachment.status === "deleted") {
    throw new AppError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found");
  }

  let authorized = attachment.ownerId.toString() === userId;
  if (!authorized && attachment.scope === "group" && attachment.groupId) {
    const member = await GroupMemberModel.findOne({
      groupId: attachment.groupId,
      userId,
      status: "active",
      role: { $in: ["owner", "admin"] }
    })
      .select("_id")
      .lean();
    if (member) {
      await ensureGroupDeviceAccess(attachment.groupId.toString(), userId, deviceId);
      authorized = true;
    }
  }

  if (!authorized) {
    throw new AppError(403, "FORBIDDEN", "You are not authorized to delete this attachment");
  }

  await deleteStoredObject(attachment.storageKey).catch(() => undefined);

  attachment.status = "deleted";
  attachment.deletedAt = new Date();
  await attachment.save();
}
