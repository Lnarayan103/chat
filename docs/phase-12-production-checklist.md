# Phase 12 — Production Readiness & Security Sign-Off Checklist

All software phases (**01–12**) are implemented in this repository. Production launch remains **gated** on completing the external/hardware items marked **Manual Sign-Off Required**.

## Implemented in Code (Verified via Automated Tests & CI)
- [x] Argon2id password hashing, short-lived JWT access tokens, rotating refresh tokens with reuse family revocation
- [x] Web `HttpOnly; SameSite=Strict` refresh-token cookies (`X-Client-Transport: web-cookie`) + in-memory access token (zero auth tokens in `localStorage`) + `Origin` CSRF validation
- [x] Signal Protocol 1:1 E2EE (`@open-e2ee/signal-protocol-sdk`) + RFC 9420 MLS group messaging (`ts-mls@2.0.1`)
- [x] Persistent storage: Web IndexedDB (`WebEncryptedIndexedDbVault` non-extractable `CryptoKey` for MLS + `clearSignalIndexedDb()` logout option); Android SQLCipher (`expo-sqlite` `useSQLCipher: true`, `PRAGMA cipher_provider`/`cipher_version` fail-closed, `expo-secure-store` Keystore key, Hermes `nobleCryptoProvider`)
- [x] Encrypted media & voice (`NCMC` v1 chunked AES-256-GCM over S3-compatible RustFS/MinIO) + Web file/voice UI (`EncryptedMediaBubble`, `MediaRecorder`) + Android `mediaService`
- [x] WebRTC 1:1 audio/video calling (`CallModal`, TURN REST HMAC-SHA1 credentials, DTLS-SRTP check, 6-digit SAS code) + Android `CallsScreen` (history + TURN diagnostics)
- [x] Privacy settings, mutual blocking, reporting, linked devices, remote revocation, export attestation
- [x] Durable `MediaCleanupOutbox` retry queue (exponential backoff + dead-letter) integrated into `deleteAccount`
- [x] Automated backup retention purge worker (`cleanup.service.ts`, `pnpm --filter @narayan-chat/server maintenance:run`) + `infrastructure/backups/backup-and-purge.sh`
- [x] Hardened Nginx config (`infrastructure/nginx/narayan-chat.conf`: TLS 1.2/1.3, HSTS, strict CSP, `Permissions-Policy`, same-origin proxy)
- [x] GitHub Actions CI workflow (`.github/workflows/ci.yml`)

## Manual Sign-Off Required Before Public Launch
- [ ] **Physical device Phase 11F matrix (F1–F11)** on real Android dev-build APK + desktop Chrome ([phase-11f-acceptance.md](phase-11f-acceptance.md))
- [ ] **Independent third-party human cryptographic audits** of `@open-e2ee/signal-protocol-sdk` and `ts-mls@2.0.1`
- [ ] **Android native WebRTC + FCM/ConnectionService** (`react-native-webrtc` dev-build plugin + background incoming call push)
- [ ] **External Coturn NAT/TURNS testing** with real TLS certificates (`5349`), `external-ip`, and rotated `TURN_STATIC_AUTH_SECRET`
- [ ] **Redis multi-node scaling**: enable `SOCKET_REDIS_ENABLED=true`, Redis-backed rate limiters, and Redis/Mongo-backed `CallReplayGuard`
- [ ] **Production secrets & TLS**: replace all `.env.example` / `docker-compose.yml` defaults, enable S3 bucket TLS + encryption at rest, verify off-site encrypted backup restore drill
- [ ] **Web Signal IndexedDB key custody**: decide on account-clearing logout default vs per-account `webSqliteStore` (since `indexedDbStore()` stores raw `metadata['databaseKey']` inside `signal-protocol-storage`)
- [ ] **Signed Git commits / release tags** and external penetration testing
