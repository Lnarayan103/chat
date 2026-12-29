# Narayan Chat — Security Architecture

## Implemented Controls (Phases 01–05)
- **Password hashing**: Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
- **Tokens**: Short-lived HS256 JWT access tokens (`15m` default) with issuer/audience validation + opaque 48-byte random refresh tokens stored only as HMAC-SHA256 hashes.
- **Rotation & reuse detection**: Refresh tokens rotate atomically; replaying a previously rotated token revokes the entire session family.
- **Device revocation**: Revoking a device sets `revoked = true`, invalidates its sessions, and disconnects active Socket.IO connections immediately. Active device/session state is also re-checked on mutating Socket.IO events (`message:send`, `message:delivered`, `message:read`, `sync:missed`).
- **Membership & plaintext guard**: All conversation/message REST routes and Socket.IO events enforce membership via `conversationMembers`. Strict Zod schemas (`.strict()`) reject unexpected plaintext fields (`text`, `body`, `content`, `plaintext`); MongoDB stores only opaque `ciphertext`.
- **Rate limiting & headers**: `express-rate-limit` on `/auth`, `/conversations`, and `/messages`; per-device sliding-window limiters on Socket.IO events; `helmet()`; disabled `x-powered-by`; strict CORS origin allowlist; `1mb` JSON payload limit.
- **Network isolation**: `docker-compose.yml` binds MongoDB, Redis, and MinIO to `127.0.0.1` for local development.

## Important Current Limitations (Not Production-Ready Yet)
- **Not yet E2EE**: Phase 04–05 handles opaque client-supplied `ciphertext` envelopes only. Audited Signal Protocol (1:1, Phase 06) and MLS/group key protocol (Phase 07) are **not** yet integrated.
- **In-memory Socket.IO rate limits**: The per-socket sliding window limiter is node-local; multi-node production deployments should back rate limiting with Redis alongside `SOCKET_REDIS_ENABLED=true`.
- **Cross-node revocation latency**: `disconnectDeviceSockets` disconnects sockets on the local Socket.IO server/adapter; Redis adapter pub/sub should be enabled when scaling beyond one server instance.
- **Metadata visibility**: Even after E2EE is implemented, the server observes routing metadata (IPs, user/device IDs, timestamps, ciphertext sizes).
