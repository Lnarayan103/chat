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

## Planned Collections (Phases 07–10)
- `attachments`, `calls`, `blockLists`
