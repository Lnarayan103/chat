# Narayan Chat — Security Architecture

## Implemented Controls (Phases 01–05)
- **Password hashing**: Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
- **Tokens**: Short-lived HS256 JWT access tokens (`15m` default) with issuer/audience validation + opaque 48-byte random refresh tokens stored only as HMAC-SHA256 hashes.
- **Rotation & reuse detection**: Refresh tokens rotate atomically; replaying a previously rotated token revokes the entire session family.
- **Device revocation**: Revoking a device sets `revoked = true`, invalidates its sessions, and disconnects active Socket.IO connections immediately. Active device/session state is also re-checked on mutating Socket.IO events (`message:send`, `message:delivered`, `message:read`, `sync:missed`).
- **Membership & plaintext guard**: All conversation/message REST routes and Socket.IO events enforce membership via `conversationMembers`. Strict Zod schemas (`.strict()`) reject unexpected plaintext fields (`text`, `body`, `content`, `plaintext`); MongoDB stores only opaque `ciphertext`.
- **1:1 E2EE (Phase 06)**: Pure TypeScript Signal Protocol PQXDH (X25519 + Ed25519 + ML-KEM-1024) + Double Ratchet + ML-KEM Braid via `@open-e2ee/signal-protocol-sdk` (MIT OR Apache-2.0) in `@narayan-chat/crypto`. Server verifies Ed25519 signatures on uploaded prekeys, atomically claims single-use OTPs (`findOneAndUpdate`), refuses silent identity overwrites, rejects `privateKey` fields, and blocks revoked devices from key distribution. Clients pin remote identities (TOFU) and fail closed with `IdentityChangedError` on change until safety-number verification.
- **Group E2EE (Phase 07)**: Standards-based RFC 9420 MLS (`MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519`, `protocolVersion: 3`) via pinned `ts-mls@2.0.1` (MIT) in `@narayan-chat/crypto`. Server validates public wire framing, enforces atomic single-use `KeyPackage` claims, atomic epoch CAS (`409 EPOCH_CONFLICT`), RBAC (`owner`/`admin` for add/remove), epoch-scoped history isolation (`[joinedAtEpoch, removedInEpoch)`), and device-scoped Socket.IO fanout. Private group keys never leave clients.
- **Rate limiting & headers**: `express-rate-limit` on `/auth`, `/conversations`, `/messages`, `/keys`, and `/groups`; per-device sliding-window limiters on Socket.IO events; `helmet()`; disabled `x-powered-by`; strict CORS origin allowlist; `1mb` JSON payload limit.
- **Network isolation**: `docker-compose.yml` binds MongoDB, Redis, and MinIO to `127.0.0.1` for local development.

## Important Current Limitations (Not Production-Ready Yet)
- **Independent cryptographic audits pending**: Neither `@open-e2ee/signal-protocol-sdk` (1:1) nor `ts-mls@2.0.1` (group MLS) has undergone an independent third-party human cryptographic firm audit. See [crypto-evaluation.md](crypto-evaluation.md) and [mls-evaluation.md](mls-evaluation.md).
- **Encrypted local client stores & Hermes WebCrypto pending UI phase**: Phase 11 Android (Expo dev build + SQLCipher + `expo-secure-store` + MLS `CryptoProvider` since Hermes lacks `crypto.subtle`) and Web (`webSqliteStore` OPFS / IndexedDB) must wire persistent encrypted stores; in-memory stores are for tests/dev only.
- **Revoked device MLS leaf removal**: Device revocation immediately blocks server access/fanout and emits `device_revoked`; cryptographic TreeKEM leaf removal completes once an owner/admin commits the MLS `remove` proposal.
- **In-memory Socket.IO rate limits**: The per-socket sliding window limiter is node-local; multi-node production deployments should back rate limiting with Redis alongside `SOCKET_REDIS_ENABLED=true`.
- **Cross-node revocation latency**: `disconnectDeviceSockets` disconnects sockets on the local Socket.IO server/adapter; Redis adapter pub/sub should be enabled when scaling beyond one server instance.
- **Metadata visibility**: Even with E2EE enabled, the server observes routing metadata (IPs, user/device IDs, group IDs, epochs, timestamps, ciphertext sizes).
