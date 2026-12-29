# Narayan Chat — Security Architecture

## Implemented Controls (Phases 01–02)
- **Password hashing**: Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
- **Tokens**: Short-lived HS256 JWT access tokens (`15m` default) with issuer/audience validation + opaque 48-byte random refresh tokens stored only as HMAC-SHA256 hashes.
- **Rotation & reuse detection**: Refresh tokens rotate atomically; replaying a previously rotated token revokes the entire session family.
- **Device revocation**: Revoking a device sets `revoked = true`, invalidates its sessions, and disconnects matching Socket.IO clients immediately. Both HTTP auth middleware and Socket.IO handshake verify device/session state on every request/connection.
- **Rate limiting & headers**: `express-rate-limit` on `/api/v1/auth/*`, `helmet()`, disabled `x-powered-by`, strict origin allowlist, `1mb` JSON payload limit.
- **Network isolation**: `docker-compose.yml` binds MongoDB, Redis, and MinIO to `127.0.0.1` for local development.

## Planned E2EE Controls (Phases 06–08)
- **1:1 Messaging**: Audited Signal Protocol implementation (client-side only). Private keys never leave client secure storage.
- **Group Messaging**: Audited group key protocol (e.g., MLS).
- **Media**: Client-side encryption prior to MinIO upload.
- **Backups**: Encrypted off-host database backups.

## Metadata Limitation
Even with end-to-end encryption, the self-hosted server necessarily observes routing metadata (IP addresses, account/device IDs, message timestamps, ciphertext sizes). This system does not claim metadata anonymity.
