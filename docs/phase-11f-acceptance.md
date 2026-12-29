# Phase 11F — Physical-Device E2EE Acceptance Checklist & Runbook

Status: **IN PROGRESS (Physical Android device verification required before Phase 11E starts)**

> **Gate rule:** Do NOT start Phase 11E (streaming encrypted media, voice messages, WebRTC calling) until every **Required** check below passes on a **real physical Android device** + **real desktop browser** against a live server.

---

## 1. Web Signal IndexedDB Encryption Audit (COMPLETED — Verified in SDK Source)

Inspected directly inside `@open-e2ee/signal-protocol-sdk@15.3.1`:
- `dist/local/store/web/adapter.js` (`IndexedDbSignalProtocolStore`)
- `dist/local/vault/indexed-db.js` (`IndexedDbSignalProtocolSecretVault`)
- `dist/local/store/web-sqlite/adapter.d.ts` (`WebSqliteSignalProtocolStore`)

| Property | Signal 1:1 (`indexedDbStore()`) | MLS + Cache (`WebEncryptedIndexedDbVault`) |
| --- | --- | --- |
| Persistent across reload/restart | **Yes** (IndexedDB) | **Yes** (IndexedDB) |
| Record payloads encrypted at rest | **Yes** (AES-256-GCM, 12-byte random IV) | **Yes** (AES-256-GCM, 12-byte random IV + AAD) |
| Key custody / wrapping | **WEAK:** raw 32-byte `databaseKey` stored in plaintext in the **same** IndexedDB (`metadata['databaseKey']`, `custody: 'same-origin'`) | **Stronger (offline):** non-extractable WebCrypto `CryptoKey` (`extractable: false`) in separate `master_keys` object store |
| Offline DB dump protection | **No** (key sits inside same DB) | **Partial** (raw key bytes cannot be exported via JS; full browser profile still allows profile-level decryption) |
| Per-account DB isolation | **No** (hardcoded `dbName = 'signal-protocol-storage'` per origin) | **Yes** (`narayan_mls_<userId>_<deviceId>`) |
| Same-origin XSS protection | **No** | **No** (requires strict CSP + `HttpOnly` refresh cookies) |

> SDK alternative `webSqliteStore` (OPFS + SQLite3 Multiple Ciphers) fixes per-account DB naming, **but** still defaults to `IndexedDbSignalProtocolSecretVault` (raw bytes in same-origin IndexedDB) because Wasm SQLite requires raw key bytes in JS/Wasm memory.

**Web Remediation Decision (Track before Production):**
1. Do NOT claim Signal IndexedDB keys are safe against an offline copy of `signal-protocol-storage` or XSS.
2. Track migrating Web Signal store to either per-account `webSqliteStore` (if multi-account same-browser is needed) or an account-scoped clearing policy on logout.
3. Track `HttpOnly; Secure; SameSite=Strict` refresh cookie migration + strict CSP ([auth-cookie-architecture.md](auth-cookie-architecture.md)).

---

## 2. Remote VM Verification Status (What Passed vs Blocked Here)

| Check | Result | Notes |
| --- | --- | --- |
| Expo config plugin introspection (`expo-sqlite` `useSQLCipher: true`) | **PASS** | Confirmed in `expo config --type introspect` (`expo-sqlite@58.0.20`, `expo-secure-store@58.0.4`) |
| Android Hermes `.hbc` bundle export (`expo export --platform android`) | **PASS** | `1597` modules, `9.3MB` `.hbc` (bundles `@narayan-chat/crypto`, `expo-sqlite`, `ts-mls` `nobleCryptoProvider`) |
| Node.js unit & live MongoDB/Express/Socket.IO integration tests | **PASS** | 27/27 unit + 7/7 integration (`persistence-e2ee.test.ts` verified restart, tamper, replay, wrong-recipient, MLS removal) |
| Physical Android device (`adb devices -l`) | **PENDING (User hardware)** | No physical phone or system image attached to remote Linux VM |
| Real device `PRAGMA cipher_provider` & `PRAGMA cipher_version` | **PENDING (User hardware)** | Must be confirmed in Devices tab on physical Android dev-build APK |

---

## 3. Physical Android Build & Run Instructions (Run on Your Windows 11 PC)

> **Important:** Do **NOT** use Expo Go — Expo Go does not compile `useSQLCipher: true`, so `AndroidSqlCipherVault` intentionally locks E2EE fail-closed.

```powershell
# 1. Start MongoDB + API server on your PC (or Docker/Linux server)
docker compose up -d mongodb minio
pnpm build:packages
pnpm dev:server

# 2. Start Web client in a second terminal
pnpm dev:web

# 3. Connect physical Android phone via USB (USB Debugging enabled) and verify adb
adb devices -l

# 4. Build & install native Android dev-client APK (with SQLCipher compiled in)
cd apps/mobile
npx expo prebuild --platform android
npx expo run:android --device
```

- Set **Server URL** on Android login screen to your PC's LAN IP (e.g., `http://192.168.1.X:5000`, reachable over Wi-Fi — **not** `10.0.2.2`, which is emulator-only).

---

## 4. Mandatory Physical-Device Acceptance Matrix (Phase 11F)

Record **PASS / FAIL + exact screenshot/value** for every row before approving Phase 11E:

| # | Test Case | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| F1 | **SQLCipher active on device** | Open Android app → **Devices** tab → **Local E2EE Storage** | Shows `Active · SQLCipher <version>` with non-empty `cipher_provider` (NOT `SQLCIPHER_UNAVAILABLE`) | `[ ]` |
| F2 | **Hermes crypto self-test** | In **Devices** tab, tap **Re-run E2EE Self-Test** | All 5 checks green: `csprng`, `sha256`, `aes256Gcm`, `mlsCiphersuite`, `ed25519SignVerify` (`mlsProvider: noble`) | `[ ]` |
| F3 | **Android Keystore capability note** | Check **Devices** tab disclosure | Shows `hardwareBackedGuaranteed: false` (never overclaims StrongBox/TEE on all phones) | `[ ]` |
| F4 | **Web DevTools IndexedDB inspection** | Web Chrome DevTools → Application → IndexedDB | Verify `narayan_mls_<userId>_<deviceId>` contains `master_keys` (`CryptoKey`, non-extractable) + encrypted `encrypted_blobs`, and verify `signal-protocol-storage` contains ciphertext values (acknowledge raw `metadata['databaseKey']` gap) | `[ ]` |
| F5 | **Web → Android 1:1 Signal** | Log in on Web (Alice) & Android (Bob) → Alice sends text | Bob decrypts plaintext cleanly; MongoDB `messages` collection holds only `ciphertext` | `[ ]` |
| F6 | **Android → Web 1:1 Signal** | Bob replies from Android | Alice decrypts plaintext cleanly | `[ ]` |
| F7 | **Full force-stop & restart recovery (1:1)** | Force-stop Android app + fully close & reopen Web browser tab → reopen chat | Old cached messages display; **new** bidirectional Web ↔ Android messages encrypt & decrypt **without** re-registering keys or losing Signal session | `[ ]` |
| F8 | **MLS Group creation & restart** | Bob uploads KeyPackages on Android → force-stop Android → Alice creates MLS group on Web & adds Bob → reopen Android → open group | Android joins Welcome from persisted private KeyPackage and decrypts Alice's group message | `[ ]` |
| F9 | **MLS post-removal confidentiality** | Alice removes Bob via TreeKEM commit → sends new message | Bob cannot decrypt post-removal epoch message and does not receive it from server history | `[ ]` |
| F10 | **Fail-closed check (Expo Go or wrong key)** | Open app in Expo Go OR clear Keystore entry manually | Composer stays locked (`E2EE Storage Locked`), plaintext never sent, explicit reset button shown for `LOCAL_STORE_KEY_LOST` | `[ ]` |
| F11 | **Remote device revocation** | From Web **Devices** tab, revoke Android device | Android Socket.IO disconnects immediately and REST calls fail | `[ ]` |

### Exact Result Template to Reply Back

```text
Device model / Android version: <e.g., Pixel 7 / Android 15>
SQLCipher provider / version: <from Devices tab>
Hermes self-test (5/5): <PASS/FAIL + details>
F1–F11 status: <list any FAIL with error text>
```
