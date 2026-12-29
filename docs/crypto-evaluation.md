# Phase 06 — Cryptographic Library Evaluation

## Requirement
Select a maintained, Signal-Protocol-compatible, permissively licensed library supporting **Node.js**, **Web (React + Vite)**, and **Android (React Native + Expo Hermes)** without hand-rolling custom cryptography.

## Candidates Evaluated

| Library | License | Maintenance | Web (Browser) | React Native / Expo (Hermes) | Audit Status | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| `@signalapp/libsignal-client` (v0.110.0) | AGPL-3.0-only | Active (official Signal Rust) | No (N-API addon only) | No (N-API not in Hermes) | Industry gold-standard, extensively scrutinized | **Rejected** for shared client package (no Web/RN build; AGPL-3.0 copyleft) |
| `signalapp/libsignal-protocol-javascript` | GPL-3.0 | Archived (Aug 2021) | Legacy | Legacy | Historical only | **Rejected** (unmaintained/archived) |
| `@privacyresearch/libsignal-protocol-typescript` (v0.0.16) | GPL-3.0-only | Stale (last publish May 2023) | Yes | Partial | Unmaintained; open Issue #92 (`isTrustedIdentity()` Promise not awaited in `SessionBuilder.processV3()`) | **Rejected** (unmaintained, known open trust-check bug, GPL-3.0, no PQ support) |
| **`@open-e2ee/signal-protocol-sdk` (v15.3.1)** | **MIT OR Apache-2.0** | **Active** (published Dec 2026) | **Yes** (pure TS) | **Yes** (pure TS, `expo-sqlite` SQLCipher + `expo-secure-store`) | Built on audited `@noble/curves`, `@noble/hashes`, `@noble/ciphers`, `@noble/post-quantum`; continuous adversarial AI reviews, **NO independent third-party human cryptographic firm audit yet** | **Selected** (behind `@narayan-chat/crypto` adapter boundary) |

## Selected Architecture
- **Protocol**: Signal Protocol PQXDH (X25519 + Ed25519 composite identity + ML-KEM-1024) + Double Ratchet + ML-KEM Braid (`protocolVersion: 2`).
- **Self-Hosted Backend**: Zero dependency on OpenE2EE's hosted relay. Public key registration, lookup, atomic one-time prekey claiming, and signed prekey rotation run on Narayan Chat's own Express + MongoDB backend (`/api/v1/keys/*`).
- **Backward Compatibility**: Phase 04–05 `protocolVersion: 1` opaque envelopes remain supported on message transport APIs.
- **No Hand-Rolled Cryptography**: All DH, signature, KEM, KDF, AEAD, and safety-number primitives are delegated to `@open-e2ee/signal-protocol-sdk` and its `@noble/*` dependencies.

## Security Assumptions & Limitations
1. **Audit status**: `@open-e2ee/signal-protocol-sdk` has **not** completed an independent third-party firm cryptographic audit. Before high-stakes/regulated production launch, schedule an external cryptographic review of the SDK version pinned in `pnpm-lock.yaml` (or replace behind `@narayan-chat/crypto`).
2. **Client-side storage**: Unit/integration tests use `InMemorySignalProtocolStore` (ephemeral, NOT for production). Phase 11 Android and Web clients **must** configure:
   - Android (Expo dev build): `expoStore()` (`expo-sqlite` + SQLCipher) + `ExpoSecureStoreSignalProtocolSecretVault` (Android Keystore) + `react-native-get-random-values`.
   - Web (React + Vite): `webSqliteStore()` (OPFS) with `IndexedDbSignalProtocolStore` fallback.
3. **TOFU identity pinning**: Initial contact keys are pinned on first use (`UNVERIFIED_TOFU`). Users should compare the 60-digit/emoji/QR composite safety number out-of-band to mitigate active server MitM attacks at first contact.
4. **Metadata**: The self-hosted server still observes account/device IDs, IP addresses, timestamps, and ciphertext sizes.
5. **Group messaging**: Encrypted group messaging (MLS / Sender Keys) is deferred to Phase 07.
