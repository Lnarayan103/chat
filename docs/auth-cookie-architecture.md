# Web Refresh-Token Hardening: HttpOnly Cookie Architecture Evaluation

Status: **Architectural Design (Phase 11D Evaluation — implementation scheduled before production launch)**

## Current State & Risk

In Phase 11A–11D, `apps/web` stores the auth session (including the rotating refresh token) in browser `localStorage` so development previews and reloads work smoothly without cross-origin cookie complications.

**Security gap:** Any successful XSS payload running in the Web app origin can directly read `localStorage` and exfiltrate both the access token and refresh token, enabling persistent session hijacking across devices until manual revocation.

Even though Phase 11D protects MLS group states and local message caches with a **non-extractable WebCrypto `AES-GCM-256` `CryptoKey`** (`extractable: false`) in IndexedDB, IndexedDB is still origin-scoped: an attacker executing JavaScript via XSS can invoke WebCrypto operations against the stored handle. Storage encryption defends against offline disk/IndexedDB dumps, **not** active same-origin XSS.

## Recommended Target Architecture (Web Client)

| Artifact | Storage Location | Properties | Lifetime |
| --- | --- | --- | --- |
| Access Token (JWT) | JavaScript memory (React ref/state only) | Never written to `localStorage` / `sessionStorage` | 15 minutes |
| Refresh Token (Opaque, rotated) | `Set-Cookie` | `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth` | 30 days (rotating on every use) |
| CSRF Token | Non-HttpOnly cookie + `X-CSRF-Token` header (double-submit) OR strict `Origin` + `Sec-Fetch-Site` check | Bound to refresh cookie path | Per session |
| E2EE Keys (Signal / MLS) | IndexedDB (`extractable: false` wrapping key) | Never leave client device | Until logout / device revoke |

> Mobile clients (`apps/mobile`) continue using JSON-body rotating refresh tokens stored in Android Keystore via `expo-secure-store` (no browser cookie jar / CSRF surface).

## Request Flow Comparison

1. **Login / Register (`/api/v1/auth/login`, `/api/v1/auth/register`)**:
   - Server issues access token in JSON response body (`accessToken`, `expiresIn`) + user/device metadata.
   - When `X-Client-Transport: web-cookie` (or dedicated `/auth/web/*` route) is used, server sets:
     `Set-Cookie: nc_refresh=<token>; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Max-Age=2592000`
   - Web app stores `accessToken` strictly in RAM (lost on tab close, immediately restored silently on reload via `POST /api/v1/auth/refresh` with `credentials: "include"`).
2. **Silent Refresh (`/api/v1/auth/refresh`)**:
   - Server validates `Origin` header matches configured `CLIENT_ORIGIN` allowlist (rejecting cross-site requests with `403`).
   - Validates double-submit CSRF token (`X-CSRF-Token`) if configured.
   - Rotates refresh token in MongoDB, revokes previous token family on reuse detection, sets new `HttpOnly` cookie, returns fresh in-memory `accessToken`.
3. **Logout (`/api/v1/auth/logout`)**:
   - Server revokes session/refresh token record and emits `Clear-Cookie` (`Max-Age=0`) on `/api/v1/auth`.
   - Client clears in-memory access token, disconnects Socket.IO, and optionally wipes local E2EE stores on shared browsers.

## Required Companion Controls

Because `HttpOnly` cookies prevent direct token string theft **but do not stop an XSS attacker from issuing authenticated API requests as the victim**, the Web origin MUST ship with:

- **Strict Content Security Policy (CSP)**: `default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'` (no `'unsafe-inline'` scripts).
- **Reverse-proxy HTTPS termination**: Required for the `Secure` cookie attribute in production (Nginx terminates TLS and proxies `/api/v1` + `/socket.io` same-origin).
- **Subresource Integrity / lockfile pinning**: Already enforced via `pnpm-lock.yaml`; add automated dependency vulnerability auditing (`pnpm audit`) in CI.
- **Short access token TTL & device revocation**: Revoking a device immediately terminates active Socket.IO connections and blocks refresh rotation.

## Trade-Offs

- **Local dev proxy**: Vite dev server proxies `/api` same-origin, so `SameSite=Strict` works locally over HTTP when `Secure` is toggled via `NODE_ENV=production` config.
- **Multi-tab sync**: Tabs can coordinate refresh via `BroadcastChannel("nc_auth")` so concurrent reloads don't trigger false refresh-token reuse revocation.
- **Migration safety**: Keep existing JSON refresh-token contract for `apps/mobile` and automated API/integration tests; add explicit cookie transport opt-in for `apps/web` in Phase 12 hardening.
