# Narayan Chat

Self-hosted, end-to-end encrypted messaging platform (Web + Android + Node.js/Express + Socket.IO + MongoDB + S3-compatible RustFS + Coturn).

> **Current Status:** All software phases **01–12** are implemented (backend, Signal 1:1 E2EE, RFC 9420 MLS groups, chunked AES-256-GCM encrypted media & voice, WebRTC 1:1 calling with Coturn TURN & SAS code, privacy/device management, durable `MediaCleanupOutbox`, automated backup purge worker, Web `HttpOnly; SameSite=Strict` cookie auth + in-memory access token, hardened Nginx CSP, GitHub Actions CI, Web media/voice/call UI, and Android SQLCipher + Hermes `nobleCryptoProvider` + Calls/Media foundation).
>
> **Launch Gates (Manual Sign-Off Required):** See [docs/phase-12-production-checklist.md](docs/phase-12-production-checklist.md) and [docs/phase-11f-acceptance.md](docs/phase-11f-acceptance.md) — physical Android APK testing (`F1–F11`), external Coturn NAT/TURNS, native `react-native-webrtc`, and independent third-party human cryptographic audits remain mandatory before public production launch.

## Quick Start (Local Dev)

1. **Install dependencies**
   ```bash
   pnpm install
   ```

2. **Configure environment**
   ```bash
   cp .env.example apps/server/.env
   # Edit JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, DB, and TURN/storage credentials
   ```

3. **Start infrastructure**
   ```bash
   # Lightweight DB only (for 16GB RAM setups)
   docker compose up -d mongodb

   # Or MongoDB + Redis + RustFS (S3-compatible object storage, replaces archived MinIO)
   pnpm infra:up

   # Add Coturn for WebRTC calling tests
   docker compose --profile calling up -d mongodb minio coturn
   ```

4. **Build packages & run backend**
   ```bash
   pnpm build:packages
   pnpm dev:server
   ```

5. **Run Web client (Phase 11A–11B)**
   ```bash
   pnpm dev:web
   # Opens http://localhost:5173 (proxies /api and /socket.io to http://localhost:5000)
   ```

6. **Run tests**
   ```bash
   pnpm build && pnpm typecheck
   pnpm test:unit
   pnpm test:integration   # sequential (--test-concurrency=1); requires live MongoDB + RustFS
   ```

## Workspace Structure

- `apps/server` — Express REST API (`/api/v1`), Socket.IO gateway, MongoDB models (Phases 01–10)
- `apps/web` — React + Vite + TypeScript client (Phase 11A–11D: persistent Signal IndexedDB + non-extractable WebCrypto AES-GCM-256 MLS vault)
- `apps/mobile` — React Native + Expo SDK 58 Android client (`expo-dev-client`, `expo-secure-store`, `expo-sqlite` with `useSQLCipher: true`, Hermes `nobleCryptoProvider`; physical APK acceptance pending in Phase 11F)
- `packages/shared` — Constants, DTO types, strict Zod validation schemas
- `packages/crypto` — Client-side Signal 1:1 E2EE, RFC 9420 MLS groups (with `exportSnapshot`/`importSnapshot` + `nobleCryptoProvider`), encrypted vault primitives, chunked AES-256-GCM media/voice, WebRTC controller & DTLS identity binding
- `packages/api-client` — Shared typed HTTP client
- `infrastructure/` — Docker, MongoDB init, Nginx, Coturn templates
- `docs/` — [Architecture](docs/architecture.md), [Database](docs/database.md), [API](docs/api.md), [Security](docs/security.md), [Auth Cookie Eval](docs/auth-cookie-architecture.md), [Crypto Eval](docs/crypto-evaluation.md), [MLS Eval](docs/mls-evaluation.md)