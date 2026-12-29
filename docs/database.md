# Narayan Chat — Database Design (`narayan_chat`)

## Implemented Collections (Phases 01–05)

### `users`
- `username` (unique, lowercase, 3–32 chars), `displayName`, `email` (optional, partial unique index), `passwordHash` (Argon2id, `select: false`), `avatar`, `bio`, `status`, timestamps.

### `devices`
- `userId`, `deviceId` (unique per `userId`), `deviceName`, `identityPublicKey`, `registrationId`, `lastSeen`, `revoked`, `revokedAt`.
- Indexes: `{ userId: 1, deviceId: 1 }` unique, `{ userId: 1, revoked: 1 }`.

### `sessions`
- `userId`, `deviceDocId`, `deviceId`, `refreshTokenHash` (HMAC-SHA256, unique), `familyId`, `expiresAt` (TTL `0`), `revokedAt`, `replacedByTokenHash`, `userAgent`, `ipAddress`.

### `conversations`
- `type` (`private | group`), `participants` (ObjectId[]), `participantKey` (deterministic sorted `"idA:idB"`, unique partial index for `private` chats), `title`, `avatar`, `lastMessageAt`, `lastMessageSeq` (atomic `$inc` per-conversation monotonic counter).
- Indexes: `{ participants: 1, lastMessageAt: -1 }`, `{ participantKey: 1 }` unique partial.

### `conversationMembers`
- `conversationId`, `userId`, `role` (`owner | admin | member`), `joinedAt`, `lastDeliveredSeq`, `lastReadSeq`.
- Indexes: `{ conversationId: 1, userId: 1 }` unique, `{ userId: 1, conversationId: 1 }`.

### `messages`
- `conversationId`, `senderId`, `senderDeviceId`, `clientMessageId` (idempotency key), `seq` (strictly monotonic per conversation), `type`, `ciphertext` (opaque encrypted envelope only; no plaintext columns), `protocolVersion`, `expiresAt` (optional partial TTL `0`), `createdAt`.
- Indexes: `{ senderId: 1, senderDeviceId: 1, clientMessageId: 1 }` unique, `{ conversationId: 1, seq: -1 }` unique, `{ conversationId: 1, createdAt: -1 }`.

### `messageReceipts`
- `messageId`, `conversationId`, `recipientUserId`, `recipientDeviceId`, `status` (`delivered | read`), `deliveredAt`, `readAt`.
- Indexes: `{ messageId: 1, recipientUserId: 1, recipientDeviceId: 1 }` unique, `{ conversationId: 1, recipientUserId: 1, status: 1 }`.

### `identityKeys`
- `userId`, `deviceDocId`, `deviceId`, `signalDeviceId` (unique per user), `registrationId`, `identity` (`version: 1`, `x25519PublicKey`, `ed25519PublicKey`), `identityCommitment`, `ecSignedPreKey`, `previousEcSignedPreKeys[]`, `kemLastResortPreKey`, `previousKemLastResortPreKeys[]`, `revoked`, `rotatedAt`.
- Indexes: `{ userId: 1, deviceDocId: 1 }` unique, `{ userId: 1, deviceId: 1 }` unique, `{ userId: 1, signalDeviceId: 1 }` unique, `{ userId: 1, revoked: 1 }`.

### `preKeys`
- `userId`, `deviceDocId`, `deviceId`, `kind` (`ec | kem`), `keyId`, `publicKey`, `signature` (for `kem`), `consumed`, `consumedAt`, `consumedByUserId`, `consumedByDeviceId`.
- Indexes: `{ userId: 1, deviceId: 1, kind: 1, keyId: 1 }` unique, `{ userId: 1, deviceId: 1, kind: 1, consumed: 1, keyId: 1 }` (atomic claim).

### MLS Group Collections (Phase 07)
- `groups`: `mlsGroupId` (unique), `name`, `description`, `ciphersuite`, `createdBy`, `currentEpoch`, `lastMessageSeq`, `lastMessageAt`.
- `group_members`: `{ groupId, userId }` (unique), `role`, `status` (`active | removed`), `joinedAtEpoch`, `removedInEpoch`.
- `group_devices`: `{ groupId, userId, deviceId }` (unique), `leafIndex`, `status` (`active | removed | revoked`), `joinedAtEpoch`, `removedInEpoch`.
- `group_key_packages`: single-use public `mls_key_package` entries; indexed `{ userId, deviceId, consumed, createdAt }`.
- `group_epochs`: `{ groupId, epoch }` (unique), `action` (`genesis | add | remove | update`), `commitMessage`, public `ratchetTree`.
- `group_welcomes`: Welcome delivery mailbox per `(recipientUserId, recipientDeviceId)`.
- `group_messages`: `mls_private_message` ciphertext only (`protocolVersion: 3`); unique `{ groupId, senderId, senderDeviceId, clientMessageId }` and `{ groupId, seq }`.
- `group_events`: audit trail for `group_created`, `member_added`, `member_removed`, `device_added`, `device_removed`, `device_revoked`, `key_update`.

### `attachments` (Phase 08)
- `ownerId`, `ownerDeviceId`, `scope` (`private | group`), `conversationId` / `groupId`, `category` (`image | video | document | voice`), `clientUploadId` (unique per owner), `storageKey` (random UUID, unique), `encrypted: true`, `mimeType: "application/octet-stream"`, `size`, `ciphertextSha256`, `status` (`pending | ready | deleted`), `uploadExpiresAt`, `completedAt`, `deletedAt`.
- **Never stores** decryption keys, nonce prefixes, original filenames, real MIME types, thumbnails, or voice durations.
- Indexes: `{ storageKey: 1 }` unique, `{ ownerId: 1, clientUploadId: 1 }` unique, `{ conversationId: 1, status: 1 }`, `{ groupId: 1, status: 1 }`.

### `calls` (Phase 09)
- `conversationId`, `clientCallId`, `callerId`, `callerDeviceId`, `calleeId`, `calleeDeviceId` (null until accepted), `type` (`audio | video`), `status` (`initiating | ringing | accepted | rejected | canceled | ended | missed | busy | timeout | failed | declined`), `startedAt`, `ringExpiresAt`, `acceptedAt`, `endedAt`, `durationSeconds`, `endReason`, `missed`, `endedByUserId`, `endedByDeviceId`, `callerDtlsFingerprint`, `calleeDtlsFingerprint`.
- **Never stores** audio/video streams, call recordings, or permanent TURN credentials.
- Indexes: `{ callerId, callerDeviceId, clientCallId }` unique, `{ conversationId, startedAt: -1 }`, `{ callerId, startedAt: -1 }`, `{ calleeId, startedAt: -1 }`, `{ status, ringExpiresAt }`, `{ status, callerId, calleeId }`.

### Privacy & Security Collections (Phase 10)
- `privacy_settings`: unique `userId`, visibility levels (`lastSeen`, `onlineStatus`, `profilePhoto`), `readReceiptsEnabled`, `typingIndicatorsEnabled`, `disappearingMessageDefaultSeconds`, `unknownDeviceAlertEnabled`.
- `blocked_users`: unique `{ blockerId, blockedId }`, index `{ blockedId }`.
- `user_reports`: `reporterId`, `reportedUserId`, `reason`, minimized `details` (no plaintext messages), `conversationId`, `status`.
- `device_security_events`: secret-free security log (`device_registered`, `device_unknown_alert`, `device_revoked`, `remote_logout`, `mls_device_removed`, `privacy_updated`, `user_blocked`, `account_exported`, `account_deleted`), `180d` TTL index.
- `privacy_audit_logs`: minimal compliance trail (`userId`, `action`, `targetId`, `outcome`), `365d` TTL index.
- `account_deletion_requests`: `userId`, `status`, `requestedAt`, `logicalDeletedAt`, `purgeAfter`, `backupRetentionDays`, `revokedSessionsCount`, `revokedDevicesCount`, `deletedMediaObjectsCount`.
