import { type AttachmentRecordDTO, type CompleteMediaUploadInput, type MediaDownloadUrlResponse, type MediaUploadUrlResponse, type RequestMediaUploadUrlInput } from "@narayan-chat/shared";
export declare function requestMediaUploadUrl(ownerId: string, ownerDeviceId: string, input: RequestMediaUploadUrlInput): Promise<MediaUploadUrlResponse>;
export declare function completeMediaUpload(ownerId: string, input: CompleteMediaUploadInput, requiredCategory?: "voice"): Promise<AttachmentRecordDTO>;
export declare function getAttachmentMetadata(attachmentId: string, userId: string, deviceId: string): Promise<AttachmentRecordDTO>;
export declare function getAttachmentDownloadUrl(attachmentId: string, userId: string, deviceId: string): Promise<MediaDownloadUrlResponse>;
export declare function deleteAttachment(attachmentId: string, userId: string, deviceId: string): Promise<void>;
//# sourceMappingURL=media.service.d.ts.map