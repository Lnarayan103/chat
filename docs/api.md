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

## Key Distribution & E2EE (`/api/v1/keys`, *Auth required*)
- `POST /api/v1/keys/register` — Register public composite identity (`version: 1`, X25519 + Ed25519), signed EC prekey, ML-KEM-1024 last-resort prekey, and optional initial one-time prekeys. Server cryptographically verifies all Ed25519 signatures and strictly rejects `privateKey` fields or silently overwriting an existing identity key.
- `GET /api/v1/keys/devices` — List authenticated user's own devices with key registration status and OTP counts.
- `GET /api/v1/keys/:userId` — List active (non-revoked) devices' public identity tuples and signed prekeys (does **not** consume OTPs).
- `GET /api/v1/keys/:userId/:deviceId` — Fetch single active device's public key metadata (`403 DEVICE_REVOKED` if revoked).
- `POST /api/v1/keys/prekeys` — Replenish EC and/or signed ML-KEM-1024 one-time prekeys (verifies KEM signatures).
- `POST /api/v1/keys/prekeys/claim` — Atomically claim one EC OTP + one KEM OTP per active target device via MongoDB `findOneAndUpdate`. Falls back to `ecOneTimePreKey: null` and `kemLastResortPreKey` when exhausted.
- `POST /api/v1/keys/signed-prekey/rotate` — Rotate signed EC prekey and/or ML-KEM-1024 last-resort prekey (retains last 5 previous signed prekeys for in-flight messages).

> **Protocol Versions:** `protocolVersion: 2` carries Signal Protocol PQXDH + Double Ratchet + ML-KEM-1024 Braid base64 ciphertexts; `protocolVersion: 1` remains accepted for Phase 04–05 backward compatibility.

## MLS Encrypted Groups (`/api/v1/groups`, *Auth required*)
- `POST /api/v1/groups/key-packages` — Upload single-use public RFC 9420 `mls_key_package` messages for the authenticated active device.
- `POST /api/v1/groups/key-packages/claim` — Atomically claim one unused `KeyPackage` per target active device (`findOneAndUpdate`).
- `GET /api/v1/groups/welcomes` — Fetch pending `mls_welcome` messages for the authenticated device.
- `POST /api/v1/groups` — Create a new MLS group at epoch `0` with initial public `ratchetTree`.
- `GET /api/v1/groups` / `GET /api/v1/groups/:id` — List active groups and inspect membership, device leaves, and latest public ratchet tree.
- `POST /api/v1/groups/:id/commits` — Atomically advance group epoch (`expectedEpoch` CAS; `409 EPOCH_CONFLICT` on concurrent collision). Only `owner`/`admin` may commit `add`/`remove`.
- `GET /api/v1/groups/:id/epochs?afterEpoch=<n>` — Sync missed public commits scoped to `[joinedAtEpoch, removedInEpoch)`.
- `POST /api/v1/groups/:id/messages` — Store RFC 9420 `mls_private_message` ciphertext (`protocolVersion: 3`, exact epoch check, strict plaintext rejection, idempotent per `clientMessageId`).
- `GET /api/v1/groups/:id/messages?limit=30&cursor=<seq>&afterSeq=<seq>` — Paginate/recover encrypted group messages scoped to `[joinedAtEpoch, removedInEpoch)`.
- `GET /api/v1/groups/:id/events?afterEpoch=<n>` — Membership and device-revocation audit events.

## Encrypted Media & Voice (`/api/v1/media`, `/api/v1/voice`, *Auth required*)
- `POST /api/v1/media/upload-url` — Returns short-lived MinIO presigned PUT URL (`application/octet-stream` only; zero keys/filenames/plaintext MIME accepted). Idempotent/resumable via `clientUploadId`.
- `POST /api/v1/media/complete` — Verifies uploaded object exists in MinIO, matches expected size, has `Content-Type: application/octet-stream`, and matches streaming SHA-256 digest before marking `ready`. Rejects and deletes mismatched/tampered objects.
- `GET /api/v1/media/:id` — Returns opaque encrypted attachment metadata (verifies private conversation membership or active MLS group device).
- `GET /api/v1/media/:id/download-url` — Returns short-lived presigned GET URL (`MINIO_PRESIGN_EXPIRY_SECONDS=120` default; contains zero decryption keys).
- `DELETE /api/v1/media/:id` — Owner (or group owner/admin) deletes object from MinIO and marks record `deleted`.
- `POST /api/v1/voice/upload-url` / `POST /api/v1/voice/complete` — Dedicated voice-note endpoints enforcing `category: "voice"` and voice size limits.

> Decryption keys, nonce prefixes, original filenames, real MIME types, durations, and waveforms travel strictly **inside** the Signal 1:1 or MLS Group E2EE message as `EncryptedMediaDescriptor` (`narayan_media` envelope).

## WebRTC 1:1 Calling (`/api/v1/calls`, *Auth required*)
- `GET /api/v1/calls/turn-credentials?forceRelay=false` — Returns short-lived ephemeral Coturn REST API TURN credentials (`expiresAtUnix:userId:deviceId`, HMAC-SHA1; `TURN_STATIC_AUTH_SECRET` is never exposed).
- `POST /api/v1/calls` — Creates an idempotent 1:1 audio/video call (`conversationId`, `type`, `clientCallId`, optional `dtlsFingerprint`), checks simultaneous/busy state, starts ring timeout timer, and emits `call:invite` to callee's active devices (or `call:busy` if occupied).
- `GET /api/v1/calls/history?cursor=<iso>&limit=30` — Paginated call history (includes `durationSeconds`, `endReason`, `missed`).
- `GET /api/v1/calls/:id` — Participant-only call record lookup.
- `PATCH /api/v1/calls/:id/answer` — Atomic accept (`ringing` → `accepted`); emits `call:accept` to caller and `call:end` (`answered_elsewhere`) to callee's sibling devices.
- `PATCH /api/v1/calls/:id/end` — Reject, cancel, or hang up an active/ringing call and compute duration.

## Advanced Privacy & Device Management (Phase 10, *Auth required*)
- `GET /api/v1/privacy/settings` / `PATCH /api/v1/privacy/settings` — Last seen, online status, profile photo visibility, read receipts, typing indicators, disappearing message default timer, unknown device alerts. Updates sync across all connected devices via `privacy:settings:updated`.
- `POST /api/v1/users/:id/block` / `DELETE /api/v1/users/:id/block` / `GET /api/v1/users/me/blocked` — Enforces mutual block across messaging, calling, typing, new conversation creation, and user search.
- `POST /api/v1/users/:id/report` — Submits minimized abuse report (`user_reports`, no plaintext message storage).
- `GET /api/v1/security/dashboard` — Aggregated privacy & device security summary.
- `GET /api/v1/security/devices` — Linked Android/Web/Desktop devices with `hasSignalKeys`, `activeSessionsCount`, `unknownDeviceWarning`.
- `DELETE /api/v1/security/devices/:id` — Unified remote logout & revocation (sessions, Signal keys + `signal:session:reset`, MLS group leaves + admin notification, active WebRTC calls `device_revoked`, immediate socket disconnect).
- `GET /api/v1/security/events` — Paginated secret-free device security history.
- `POST /api/v1/account/export` — Exports profile, settings, devices, metadata, and ciphertexts only (`containsPrivateKeys: false`, `containsPlaintextMessages: false`).
- `POST /api/v1/account/delete` — Password + `confirmUsername` confirmation; performs immediate logical deletion/anonymization, revokes all devices/sessions/keys/MLS leaves, terminates active calls, deletes live S3 media objects, disconnects sockets, and tracks backup expiration (`BACKUP_RETENTION_DAYS=30`).

## Socket.IO Realtime Events
Pass JWT via `auth: { token: "<accessToken>" }` or `Authorization: Bearer <accessToken>`. All mutating events verify conversation/group membership, active device/session state, strict Zod schemas, and per-device sliding-window rate limits.

| Event | Direction | Purpose |
| --- | --- | --- |
| `message:send` | Client → Server (ack) | Send opaque/Signal 1:1 encrypted envelope (idempotent) |
| `message:new` | Server → Client | Multi-device fanout to all participant devices |
| `message:delivered` | Client ↔ Server (ack) | Record/broadcast idempotent delivery receipt |
| `message:read` | Client ↔ Server (ack) | Record/broadcast idempotent read receipt (suppressed when `readReceiptsEnabled: false`) |
| `typing:start` / `typing:stop` | Client ↔ Server (ack) | Conversation-scoped typing indicator (suppressed when `typingIndicatorsEnabled: false` or blocked) |
| `sync:missed` | Client → Server (ack) | Fetch 1:1 messages with `seq > afterSeq` after reconnect |
| `group:message:send` | Client → Server (ack) | Send MLS `PrivateMessage` (idempotent, active device + exact epoch) |
| `group:message:new` | Server → Client | Device-scoped fanout to active group member devices only |
| `group:commit:new` | Server → Client | Broadcast new epoch commit to active remaining devices |
| `group:welcome:new` | Server → Client | Deliver `mls_welcome` strictly to joining device |
| `group:event:new` | Server → Client | Notify admins/members of membership or `device_revoked` events |
| `group:sync` | Client → Server (ack) | Recover missed epochs + group messages after reconnect |
| `call:invite` | Client ↔ Server (ack) | Initiate 1:1 audio/video call to callee's active devices |
| `call:ringing` | Client ↔ Server (ack) | Callee acknowledges incoming ring |
| `call:accept` | Client ↔ Server (ack) | Atomic answer; notifies caller + `answered_elsewhere` on sibling devices |
| `call:reject` | Client ↔ Server (ack) | Callee rejects ringing call |
| `call:cancel` | Client ↔ Server (ack) | Caller cancels ringing call (logged as missed) |
| `call:busy` | Client ↔ Server (ack) | Caller/callee busy notification |
| `call:timeout` | Server → Client | Server-side ring timer expired (logged as missed) |
| `call:offer` / `call:answer` | Client ↔ Server (ack) | DTLS-SRTP SDP + opaque Signal-encrypted identity binding envelope |
| `call:ice` | Client ↔ Server (ack) | Trickle ICE candidate relay strictly between accepted devices |
| `call:end` | Client ↔ Server (ack) | Terminate call (`hangup`, `device_revoked`, `security_mismatch`, etc.) |
| `privacy:settings:updated` | Server → Client | Real-time sync of privacy changes across all user's devices |
| `security:event:new` | Server → Client | Real-time unknown-device / revocation / privacy security alerts |
| `signal:session:reset` | Server → Client | Instruct peers to reset Signal session after device revocation |
