# Narayan Chat — Architecture

Self-hosted, end-to-end encrypted messaging platform targeting Web (React + Vite) and Android (React Native + Expo) over a unified Node.js/Express + Socket.IO + MongoDB backend.

## High-Level Components

- **Web (`apps/web`)**: React + Vite + TypeScript client (Phase 11).
- **Mobile (`apps/mobile`)**: React Native + Expo + TypeScript Android client (Phase 11).
- **Server (`apps/server`)**: Express REST API (`/api/v1`), Socket.IO realtime gateway, MongoDB via Mongoose.
- **Shared Packages**:
  - `@narayan-chat/shared`: Constants, DTO types, Zod validation schemas.
  - `@narayan-chat/crypto`: Client-side E2EE interfaces (audited Signal Protocol + MLS integration scheduled for Phases 06–07).
  - `@narayan-chat/api-client`: Typed HTTP client shared by Web and Mobile.
- **Infrastructure (`docker-compose.yml`)**: MongoDB, Redis (future Socket.IO adapter & presence), MinIO (encrypted media objects), Coturn (WebRTC TURN/STUN under `calling` profile).

## Build Phases

| Phase | Scope | Status |
| --- | --- | --- |
| 01 | Monorepo setup, server scaffold, Docker & docs | Done |
| 02 | MongoDB connection, auth API, device registration, token rotation, Socket.IO auth | Done |
| 03 | User profiles & search | Done (basic endpoints wired) |
| 04 | Conversations & message storage | Planned |
| 05 | Socket.IO live private messaging & Redis adapter | Planned |
| 06 | Audited Signal Protocol E2EE (1:1) | Planned |
| 07 | Audited group key protocol (MLS) | Planned |
| 08–10 | Encrypted media (MinIO), voice notes, WebRTC calling | Planned |
| 11–12 | Web & Android clients, security audit & production deploy | Planned |
