# Narayan Chat — API Reference (`/api/v1`)

## Health
- `GET /api/v1/health` — Returns API status, version, and MongoDB connection state (`200` when connected, `503` when degraded).

## Authentication
- `POST /api/v1/auth/register` — Creates user + registers initial device, returns `{ user, device, tokens }`.
- `POST /api/v1/auth/login` — Verifies Argon2id password, registers/updates non-revoked device, rotates device session, returns `{ user, device, tokens }`.
- `POST /api/v1/auth/refresh` — Atomically rotates refresh token; replays revoke the entire token family.
- `POST /api/v1/auth/logout` *(Auth required)* — Revokes current session (and optional refresh token).
- `GET /api/v1/auth/me` *(Auth required)* — Returns authenticated user and current device.

## Users & Devices *(Auth required)*
- `GET /api/v1/users/search?q=<query>` — Case-insensitive search across `username` and `displayName` (min 2 chars).
- `GET /api/v1/users/:id` — Lookup active user by ObjectId or username.
- `PATCH /api/v1/users/me` — Update `displayName`, `bio`, `avatar`, or `email`.
- `GET /api/v1/users/me/devices` — List all registered devices for the current user.
- `DELETE /api/v1/users/me/devices/:id` — Revoke a device by document `_id` or `deviceId`, revoke all of its sessions, and disconnect its active Socket.IO connections.

## Conversations & Messaging *(Auth required)*
- `GET /api/v1/conversations` — Lists authenticated user's conversations sorted by latest activity.
- `POST /api/v1/conversations` — Creates or idempotently returns a private conversation (`{ participantId }`). Returns `201` on create, `200` when returning an existing chat.
- `GET /api/v1/conversations/:id/messages?limit=30&cursor=<seq>` — Backward cursor pagination (descending `seq`) for conversation members.
- `GET /api/v1/conversations/:id/messages?limit=30&afterSeq=<seq>` — Forward catch-up recovery (ascending `seq`) after reconnect.
- `POST /api/v1/messages` — Stores an opaque encrypted message envelope (`conversationId`, `clientMessageId`, `type`, `ciphertext`, `protocolVersion`, optional `expiresAt`). Strictly rejects unexpected plaintext fields (`text`, `body`, `content`, `plaintext`). Idempotent per `(senderId, senderDeviceId, clientMessageId)` and emits `message:new` to all participant devices.
- `PATCH /api/v1/messages/:id/receipt` — Records idempotent, monotonic (`delivered` -> `read`) per-device receipt and notifies sender + recipient's other devices.

> **Important:** Payload envelopes are treated as opaque client-encrypted data, **not** production Signal Protocol E2EE yet. Audited cryptographic integration is planned for Phase 06.

## Socket.IO Realtime Events
Pass JWT via `auth: { token: "<accessToken>" }` or `Authorization: Bearer <accessToken>`. All mutating events verify conversation membership, active device/session state, strict Zod schemas, and per-device sliding-window rate limits.

| Event | Direction | Purpose |
| --- | --- | --- |
| `message:send` | Client → Server (ack) | Send opaque encrypted envelope (idempotent) |
| `message:new` | Server → Client | Multi-device fanout to all participant devices |
| `message:delivered` | Client ↔ Server (ack) | Record/broadcast idempotent delivery receipt |
| `message:read` | Client ↔ Server (ack) | Record/broadcast idempotent read receipt |
| `typing:start` / `typing:stop` | Client ↔ Server (ack) | Conversation-scoped typing indicator |
| `sync:missed` | Client → Server (ack) | Fetch messages with `seq > afterSeq` after reconnect |
