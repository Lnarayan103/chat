# Phase 07 — MLS (RFC 9420) Library Evaluation

## Objective
Select a standards-based **RFC 9420 Messaging Layer Security (MLS)** library for encrypted group messaging — without reimplementing MLS primitives or substituting ordinary Sender Keys.

## Candidates Evaluated

| Library | License | Protocol | Node.js | Browser | React Native / Expo Hermes | Audit Status | Decision |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **`ts-mls` (`2.0.1`, exact pin)** | **MIT** | **RFC 9420 MLS** (mandatory suite `0x0001` + PQ suites available) | Yes (Node 20+) | Yes (WebCrypto) | Requires custom `CryptoProvider` or WebCrypto polyfill (Hermes lacks `crypto.subtle`) | **No formal third-party audit yet** (author disclaimer in README) | **Selected** behind `@narayan-chat/crypto` |
| `mls-ts` (`0.1.0`) | MIT | OpenMLS Rust → WASM | Yes | Yes (WASM) | Hidden WebView bridge prototype (`mls4rn`) | Prototype wrapper around OpenMLS; author flags API unstable & `file:./wasm` packaging | Rejected for now (packaging/prototype constraints) |
| Sender Keys (`@open-e2ee/signal-protocol-sdk`) | MIT OR Apache-2.0 | Signal Sender Keys (NOT MLS) | Yes | Yes | Yes | AI-reviewed only | Rejected as primary group protocol (does not satisfy RFC 9420 MLS requirement) |

## Selected Configuration
- **Package**: `ts-mls@2.0.1` (pinned exact version for deterministic wire encoding across clients).
- **Ciphersuite**: `MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519` (RFC 9420 mandatory-to-implement suite `0x0001`).
- **Authentication Service**: `createNarayanMlsAuthService()` enforces basic credential identity `"<userId>:<deviceId>"` and 32-byte Ed25519 public key (does NOT use `unsafeTestingAuthenticationService`).
- **Secret Zeroization**: Consumed commit and application message secrets are zeroized via `zeroOutUint8Array()`.

## Regression & Property Checks
Because historical `ts-mls` `1.6.2` had `GHSA-gwp3-968w-m7gv` (removed-member confidentiality issue), `apps/server/tests/unit/mls-groups.test.ts` and `apps/server/tests/integration/mls-groups-realtime.test.ts` explicitly verify:
- Removed member cannot decrypt post-removal application messages (with or without receiving the Remove commit).
- Newly added member cannot decrypt pre-join messages (cryptographically and via server epoch policy `epoch >= joinedAtEpoch`).
- Replayed `PrivateMessage` fails decryption once its generation key is consumed.
- Non-members cannot decrypt group ciphertexts.
- Self-update commits advance epochs cleanly and rollback closures revert local state on `409 EPOCH_CONFLICT`.

## Security Assumptions & Known Limitations
1. **No formal third-party audit**: `ts-mls` explicitly disclaims that it has not undergone a formal security audit.
2. **React Native / Expo Hermes runtime**: `ts-mls` uses WebCrypto (`crypto.subtle`) via `@hpke/core`. Phase 11 Android integration must supply/verify a pure-JS or native `CryptoProvider` (e.g., `@noble/*` / `react-native-quick-crypto`) rather than assuming `crypto.subtle` exists on Hermes.
3. **Device revocation leaf removal**: When a device is revoked via `DELETE /api/v1/users/me/devices/:id`, the server immediately blocks it from future broadcasts, message sends, KeyPackage claims, and epochs, and emits a `device_revoked` event. Cryptographic TreeKEM leaf removal completes once a group owner/admin commits the MLS `remove` proposal for that leaf.
4. **In-memory client state in tests**: Phase 11 clients must persist MLS `ClientState` and local private `KeyPackage` maps inside encrypted device-local storage (`expo-sqlite` SQLCipher / OPFS / IndexedDB).
5. **Metadata**: Server still observes group membership lists, epoch numbers, timestamps, and ciphertext sizes.
6. **RFC 9420 interop test vectors**: External `mlswg/mls-implementations` vector corpus checks against our exact `ts-mls@2.0.1` pin are recommended in CI before production.
