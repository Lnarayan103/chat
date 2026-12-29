# Narayan Chat — Database Design (`narayan_chat`)

## Implemented Collections (Phase 02)

### `users`
- `username` (unique, lowercase, 3–32 chars)
- `displayName`
- `email` (optional, partial unique index when string)
- `passwordHash` (Argon2id, `select: false`)
- `avatar`, `bio`, `status` (`active | suspended | deleted`)
- `createdAt`, `updatedAt`

### `devices`
- `userId` (ObjectId → `users`)
- `deviceId` (client-generated device identifier; unique per `userId`)
- `deviceName`
- `identityPublicKey` (base64 public key only; private keys NEVER leave the client)
- `registrationId` (Signal registration ID)
- `lastSeen`, `revoked`, `revokedAt`
- Indexes: `{ userId: 1, deviceId: 1 }` unique, `{ userId: 1, revoked: 1 }`

### `sessions`
- `userId`, `deviceDocId`, `deviceId`
- `refreshTokenHash` (HMAC-SHA256 hash of opaque refresh token; unique)
- `familyId` (for refresh-token reuse detection)
- `expiresAt` (MongoDB TTL index `expireAfterSeconds: 0`)
- `revokedAt`, `replacedByTokenHash`, `userAgent`, `ipAddress`

## Planned Collections (Phases 04–10)
- `identityKeys`, `preKeys` (public E2EE key bundles)
- `conversations` (indexed on `participants`)
- `messages` (ciphertext only; indexed on `{ conversationId: 1, createdAt: -1 }`, TTL on `expiresAt`)
- `groupMembers`, `attachments`, `calls`, `blockLists`
