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

export const CALL_STATUSES = ["ringing", "accepted", "ended", "missed", "declined"] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];

export const RECEIPT_STATUSES = ["delivered", "read"] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const CLIENT_MESSAGE_TYPES = ["text", "image", "video", "audio", "file"] as const;
export type ClientMessageType = (typeof CLIENT_MESSAGE_TYPES)[number];

export const MLS_CIPHERSUITE_NAME = "MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519" as const;
export const MLS_ENVELOPE_PROTOCOL_VERSION = 3 as const;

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
  CALL_OFFER: "call:offer",
  CALL_ANSWER: "call:answer",
  CALL_ICE: "call:ice",
  CALL_END: "call:end"
} as const;
