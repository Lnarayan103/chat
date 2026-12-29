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

## Socket.IO Handshake Authentication
Pass the JWT access token via `auth: { token: "<accessToken>" }` or `Authorization: Bearer <accessToken>`. The server verifies the JWT, active user status, non-revoked device, and active session before allowing connection.
