import type {
  CallStatus,
  CallType,
  ConversationType,
  GroupRole,
  MessageType,
  UserStatus
} from "../constants/index.js";

export interface PublicUserDTO {
  id: string;
  username: string;
  displayName: string;
  email?: string | null;
  avatar: string | null;
  bio: string;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceDTO {
  id: string;
  userId: string;
  deviceId: string;
  deviceName: string;
  identityPublicKey?: string | null;
  registrationId?: number | null;
  lastSeen: string;
  revoked: boolean;
  createdAt: string;
}

export interface AuthTokenPair {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: string;
  refreshTokenExpiresAt: string;
}

export interface AuthSessionResponse {
  user: PublicUserDTO;
  device: DeviceDTO;
  tokens: AuthTokenPair;
}

export interface ConversationDTO {
  id: string;
  type: ConversationType;
  participants: string[];
  title?: string | null;
  avatar?: string | null;
  lastMessageAt: string | null;
  createdAt: string;
}

export interface GroupMemberDTO {
  conversationId: string;
  userId: string;
  role: GroupRole;
  joinedAt: string;
}

export interface EncryptedMessageDTO {
  id: string;
  conversationId: string;
  senderId: string;
  deviceId: string;
  type: MessageType;
  ciphertext: string;
  protocolVersion: number;
  createdAt: string;
  expiresAt: string | null;
}

export interface AttachmentDTO {
  id: string;
  conversationId: string;
  storageKey: string;
  encrypted: boolean;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface CallRecordDTO {
  id: string;
  conversationId: string;
  callerId: string;
  type: CallType;
  status: CallStatus;
  startedAt: string;
  endedAt: string | null;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
