# Narayan Chat

Self-hosted, end-to-end encrypted messaging platform (Web + Android + Node.js/Express + Socket.IO + MongoDB).

> **Current Status:** Phases 01–02 implemented (monorepo setup, shared/crypto/api-client packages, Express + Socket.IO server, MongoDB connection, Argon2id auth, device registration/revocation, rotating refresh tokens, user profile & search, Docker Compose, docs). End-to-end encryption (`@narayan-chat/crypto`) is currently interfaces only and will integrate an audited Signal Protocol / MLS library in Phases 06–07.

## Quick Start (Local Dev)

1. **Install dependencies**
   ```bash
   pnpm install
   ```

2. **Configure environment**
   ```bash
   cp .env.example apps/server/.env
   # Edit JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, and DB credentials
   ```

3. **Start MongoDB (lightweight for 16GB RAM setups)**
   ```bash
   docker compose up -d mongodb
   ```
   *(Or run `pnpm infra:up` to start MongoDB + Redis + MinIO. Add `--profile calling` when testing Coturn.)*

4. **Build packages & run server**
   ```bash
   pnpm build:packages
   pnpm dev:server
   ```

5. **Check health**
   ```bash
   curl http://localhost:5000/api/v1/health
   ```

## Workspace Structure

- `apps/server` — Express REST API (`/api/v1`), Socket.IO gateway, MongoDB models
- `apps/web` — React + Vite + TypeScript client scaffold (Phase 11)
- `apps/mobile` — React Native + Expo + TypeScript client scaffold (Phase 11)
- `packages/shared` — Constants, DTO types, Zod validation schemas
- `packages/crypto` — Client-side E2EE contracts (audited Signal/MLS planned)
- `packages/api-client` — Shared typed HTTP client
- `infrastructure/` — Docker, MongoDB init, Nginx, Coturn templates
- `docs/` — [Architecture](docs/architecture.md), [Database](docs/database.md), [API](docs/api.md), [Security](docs/security.md)