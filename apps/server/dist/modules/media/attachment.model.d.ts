import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { type AttachmentRecordDTO } from "@narayan-chat/shared";
/**
 * Stores ONLY encrypted object metadata.
 * Decryption keys, nonce prefixes, original filenames, plaintext MIME types,
 * thumbnails, and durations MUST NEVER be persisted in this collection.
 */
declare const attachmentSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    status: "deleted" | "pending" | "ready";
    size: number;
    ownerId: import("mongoose").Types.ObjectId;
    ownerDeviceId: string;
    scope: "private" | "group";
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    storageKey: string;
    encrypted: boolean;
    mimeType: string;
    ciphertextSha256: string;
    uploadExpiresAt: NativeDate;
    conversationId?: import("mongoose").Types.ObjectId | null | undefined;
    groupId?: import("mongoose").Types.ObjectId | null | undefined;
    completedAt?: NativeDate | null | undefined;
    deletedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    status: "deleted" | "pending" | "ready";
    size: number;
    ownerId: import("mongoose").Types.ObjectId;
    ownerDeviceId: string;
    scope: "private" | "group";
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    storageKey: string;
    encrypted: boolean;
    mimeType: string;
    ciphertextSha256: string;
    uploadExpiresAt: NativeDate;
    conversationId?: import("mongoose").Types.ObjectId | null | undefined;
    groupId?: import("mongoose").Types.ObjectId | null | undefined;
    completedAt?: NativeDate | null | undefined;
    deletedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & import("mongoose").FlatRecord<{
    status: "deleted" | "pending" | "ready";
    size: number;
    ownerId: import("mongoose").Types.ObjectId;
    ownerDeviceId: string;
    scope: "private" | "group";
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    storageKey: string;
    encrypted: boolean;
    mimeType: string;
    ciphertextSha256: string;
    uploadExpiresAt: NativeDate;
    conversationId?: import("mongoose").Types.ObjectId | null | undefined;
    groupId?: import("mongoose").Types.ObjectId | null | undefined;
    completedAt?: NativeDate | null | undefined;
    deletedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type Attachment = InferSchemaType<typeof attachmentSchema>;
export type AttachmentDocument = HydratedDocument<Attachment>;
export declare const AttachmentModel: import("mongoose").Model<{
    status: "deleted" | "pending" | "ready";
    size: number;
    ownerId: import("mongoose").Types.ObjectId;
    ownerDeviceId: string;
    scope: "private" | "group";
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    storageKey: string;
    encrypted: boolean;
    mimeType: string;
    ciphertextSha256: string;
    uploadExpiresAt: NativeDate;
    conversationId?: import("mongoose").Types.ObjectId | null | undefined;
    groupId?: import("mongoose").Types.ObjectId | null | undefined;
    completedAt?: NativeDate | null | undefined;
    deletedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    status: "deleted" | "pending" | "ready";
    size: number;
    ownerId: import("mongoose").Types.ObjectId;
    ownerDeviceId: string;
    scope: "private" | "group";
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    storageKey: string;
    encrypted: boolean;
    mimeType: string;
    ciphertextSha256: string;
    uploadExpiresAt: NativeDate;
    conversationId?: import("mongoose").Types.ObjectId | null | undefined;
    groupId?: import("mongoose").Types.ObjectId | null | undefined;
    completedAt?: NativeDate | null | undefined;
    deletedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}> & {
    status: "deleted" | "pending" | "ready";
    size: number;
    ownerId: import("mongoose").Types.ObjectId;
    ownerDeviceId: string;
    scope: "private" | "group";
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    storageKey: string;
    encrypted: boolean;
    mimeType: string;
    ciphertextSha256: string;
    uploadExpiresAt: NativeDate;
    conversationId?: import("mongoose").Types.ObjectId | null | undefined;
    groupId?: import("mongoose").Types.ObjectId | null | undefined;
    completedAt?: NativeDate | null | undefined;
    deletedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function toAttachmentRecordDTO(doc: AttachmentDocument): AttachmentRecordDTO;
export {};
//# sourceMappingURL=attachment.model.d.ts.map