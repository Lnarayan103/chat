# Narayan Chat — Architecture

Self-hosted, end-to-end encrypted messaging platform targeting Web (React + Vite) and Android (React Native + Expo) over a unified Node.js/Express + Socket.IO + MongoDB backend.

## High-Level Components

- **Web (`apps/web`)**: React + Vite + TypeScript client (Phase 11A–11B active).
- **Mobile (`apps/mobile`)**: React Native + Expo + TypeScript Android client (Phase 11C planned).
- **Server (`apps/server`)**: Express REST API (`/api/v1`), Socket.IO realtime gateway (with optional Redis adapter via `SOCKET_REDIS_ENABLED=true` & `REDIS_URL`), MongoDB via Mongoose.
- **Shared Packages**:
  - `@narayan-chat/shared`: Constants, DTO types, strict Zod validation schemas.
  - `@narayan-chat/crypto`: Client-side Signal Protocol PQXDH + Double Ratchet (`@open-e2ee/signal-protocol-sdk`), RFC 9420 MLS group messaging (`ts-mls@2.0.1`), chunked AES-256-GCM media/voice (`@noble/ciphers`, `@noble/hashes`), and WebRTC controller with Signal-authenticated DTLS-SRTP binding.
  - `@narayan-chat/api-client`: Typed HTTP client shared by Web and Mobile.
- **Infrastructure (`docker-compose.yml`)**: MongoDB, Redis, S3-compatible object storage (RustFS, drop-in for archived MinIO), Coturn (`calling` profile).

## Build Phases

| Phase | Scope | Status |
| --- | --- | --- |
| 01 | Monorepo setup, server scaffold, Docker & docs | Done |
| 02 | MongoDB connection, auth API, device registration, token rotation, Socket.IO auth | Done |
| 03 | User profiles & search | Done (basic endpoints wired) |
| 04 | Conversations, membership, encrypted envelope storage, cursor pagination, idempotent receipts | Done |
| 05 | Authenticated Socket.IO messaging, multi-device fanout, typing, receipts, reconnect sync, rate limits, optional Redis adapter | Done |
| 06 | Signal Protocol PQXDH + Double Ratchet 1:1 E2EE (`@open-e2ee/signal-protocol-sdk`) & `/api/v1/keys/*` | Done |
| 07 | Standards-based MLS (RFC 9420) encrypted group messaging (`ts-mls@2.0.1`) | Done |
| 08 | Client-side chunked AES-256-GCM encrypted media & voice messages via S3 presigned URLs (RustFS / MinIO SDK) | Done |
| 09 | 1:1 WebRTC audio/video calling, Coturn TURN REST credentials, DTLS-SRTP Signal identity binding | Done |
| 10 | Advanced privacy settings, blocking, reporting, linked devices, remote logout, export & deletion | Done |
| 11A–11B | Web client foundation, auth, Socket.IO, 1:1 E2EE & MLS chat, privacy & linked devices | Done (in-memory keys; 11D persistence pending) |
| 11C | Android foundation (`apps/mobile`, Expo SDK 58 dev build, SecureStore, nav, API & Socket.IO) | Done (no mock E2EE; 11D persistence pending) |
| 11D | Real persistent E2EE stores (Android SQLCipher + Hermes WebCrypto; Web encrypted IndexedDB/OPFS) | Next |
| 11E–11F | Streaming encrypted media, voice, WebRTC calling, physical browser↔Android tests | Planned |
| 12 | Backup purge scheduler, atomic deletion queue, third-party crypto audit & production deploy | Planned |
