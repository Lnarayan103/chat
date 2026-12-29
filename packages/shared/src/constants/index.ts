export const APP_NAME = "Narayan Chat";
export const APP_VERSION = "1.0.0";
export const API_PREFIX = "/api/v1";

export const USER_STATUSES = ["active", "suspended", "deleted"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const CONVERSATION_TYPES = ["private", "group"] as const;
export type ConversationType = (typeof CONVERSATION_TYPES)[number];

export const MESSAGE_TYPES = ["text", "image", "video", "audio", "file", "system"] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const GROUP_ROLES = ["owner", "admin", "member"] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];

export const CALL_TYPES = ["audio", "video"] as const;
export type CallType = (typeof CALL_TYPES)[number];

export const CALL_STATUSES = [
  "initiating",
  "ringing",
  "accepted",
  "rejected",
  "canceled",
  "ended",
  "missed",
  "busy",
  "timeout",
  "failed",
  "declined"
] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];

export const CALL_END_REASONS = [
  "hangup",
  "rejected",
  "canceled",
  "busy",
  "timeout",
  "device_revoked",
  "disconnect",
  "ice_failed",
  "security_mismatch",
  "answered_elsewhere"
] as const;
export type CallEndReason = (typeof CALL_END_REASONS)[number];

export const RECEIPT_STATUSES = ["delivered", "read"] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const CLIENT_MESSAGE_TYPES = ["text", "image", "video", "audio", "file"] as const;
export type ClientMessageType = (typeof CLIENT_MESSAGE_TYPES)[number];

export const MLS_CIPHERSUITE_NAME = "MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519" as const;
export const MLS_ENVELOPE_PROTOCOL_VERSION = 3 as const;

export const MEDIA_CATEGORIES = ["image", "video", "document", "voice"] as const;
export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];

export const ATTACHMENT_STATUSES = ["pending", "ready", "deleted"] as const;
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];

export const MEDIA_SIZE_LIMITS_BYTES: Record<MediaCategory, number> = {
  image: 25 * 1024 * 1024, // 25 MiB
  video: 100 * 1024 * 1024, // 100 MiB
  document: 50 * 1024 * 1024, // 50 MiB
  voice: 15 * 1024 * 1024 // 15 MiB
};

export const MEDIA_ALLOWED_MIMES: Record<MediaCategory, readonly string[]> = {
  image: ["image/jpeg", "image/png", "image/webp"],
  video: ["video/mp4"],
  document: [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ],
  voice: ["audio/ogg", "audio/webm", "audio/mp4", "audio/wav"]
};

export const DEFAULT_MEDIA_CHUNK_SIZE = 256 * 1024; // 256 KiB plaintext slices

export const GROUP_EVENT_TYPES = [
  "group_created",
  "member_added",
  "member_removed",
  "device_added",
  "device_removed",
  "device_revoked",
  "epoch_advanced",
  "key_update"
] as const;
export type GroupEventType = (typeof GROUP_EVENT_TYPES)[number];

export const SOCKET_EVENTS = {
  MESSAGE_SEND: "message:send",
  MESSAGE_NEW: "message:new",
  MESSAGE_DELIVERED: "message:delivered",
  MESSAGE_READ: "message:read",
  TYPING_START: "typing:start",
  TYPING_STOP: "typing:stop",
  SYNC_MISSED: "sync:missed",
  GROUP_MESSAGE_SEND: "group:message:send",
  GROUP_MESSAGE_NEW: "group:message:new",
  GROUP_COMMIT_NEW: "group:commit:new",
  GROUP_WELCOME_NEW: "group:welcome:new",
  GROUP_EVENT_NEW: "group:event:new",
  GROUP_SYNC: "group:sync",
  PRESENCE_UPDATE: "presence:update",
  CALL_INVITE: "call:invite",
  CALL_RINGING: "call:ringing",
  CALL_ACCEPT: "call:accept",
  CALL_REJECT: "call:reject",
  CALL_CANCEL: "call:cancel",
  CALL_OFFER: "call:offer",
  CALL_ANSWER: "call:answer",
  CALL_ICE: "call:ice",
  CALL_END: "call:end",
  CALL_BUSY: "call:busy",
  CALL_TIMEOUT: "call:timeout"
} as const;
