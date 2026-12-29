import { Schema, model, type HydratedDocument, type InferSchemaType } from "mongoose";
import { ATTACHMENT_STATUSES, MEDIA_CATEGORIES, type AttachmentRecordDTO } from "@narayan-chat/shared";

/**
 * Stores ONLY encrypted object metadata.
 * Decryption keys, nonce prefixes, original filenames, plaintext MIME types,
 * thumbnails, and durations MUST NEVER be persisted in this collection.
 */
const attachmentSchema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    ownerDeviceId: { type: String, required: true, trim: true, maxlength: 128 },
    scope: { type: String, enum: ["private", "group"], required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", default: null },
    groupId: { type: Schema.Types.ObjectId, ref: "Group", default: null },
    category: { type: String, enum: MEDIA_CATEGORIES, required: true },
    clientUploadId: { type: String, required: true, trim: true, maxlength: 128 },
    storageKey: { type: String, required: true, unique: true },
    encrypted: { type: Boolean, required: true, default: true },
    mimeType: { type: String, required: true, default: "application/octet-stream" },
    size: { type: Number, required: true, min: 1 },
    ciphertextSha256: { type: String, required: true },
    status: { type: String, enum: ATTACHMENT_STATUSES, required: true, default: "pending" },
    uploadExpiresAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null }
  },
  { collection: "attachments", timestamps: true }
);

attachmentSchema.index({ ownerId: 1, clientUploadId: 1 }, { unique: true });
attachmentSchema.index({ conversationId: 1, status: 1 });
attachmentSchema.index({ groupId: 1, status: 1 });

export type Attachment = InferSchemaType<typeof attachmentSchema>;
export type AttachmentDocument = HydratedDocument<Attachment>;

export const AttachmentModel = model<Attachment>("Attachment", attachmentSchema);

export function toAttachmentRecordDTO(doc: AttachmentDocument): AttachmentRecordDTO {
  return {
    id: doc._id.toString(),
    ownerId: doc.ownerId.toString(),
    scope: doc.scope,
    conversationId: doc.conversationId ? doc.conversationId.toString() : null,
    groupId: doc.groupId ? doc.groupId.toString() : null,
    category: doc.category,
    clientUploadId: doc.clientUploadId,
    storageKey: doc.storageKey,
    encrypted: true,
    mimeType: "application/octet-stream",
    size: doc.size,
    ciphertextSha256: doc.ciphertextSha256,
    status: doc.status,
    uploadExpiresAt: doc.uploadExpiresAt.toISOString(),
    completedAt: doc.completedAt ? doc.completedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString()
  };
}
