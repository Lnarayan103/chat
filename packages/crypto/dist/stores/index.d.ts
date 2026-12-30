/**
 * Device-local key storage helpers.
 *
 * Platform adapters:
 * - Android (Expo / React Native): import `@open-e2ee/signal-protocol-sdk/local/store/expo`
 *   directly inside `apps/mobile` so Web/Node bundles never pull native Expo modules.
 * - Web (React + Vite): `@open-e2ee/signal-protocol-sdk/local/store/web` (`indexedDbStore()`)
 *   plus `WebEncryptedIndexedDbVault` (non-extractable WebCrypto AES-GCM-256 key) for MLS state
 *   and local message cache.
 * - Node / unit tests: `InMemorySignalProtocolStore` and `createWrappedKeyVault`.
 *
 * Private encryption keys MUST NEVER be sent to the Narayan Chat backend.
 */
export { InMemorySignalProtocolStore, type SignalProtocolLocalStore } from "@open-e2ee/signal-protocol-sdk/local/store";
export * from "./persistence.js";
export * from "./webEncryptedVault.js";
//# sourceMappingURL=index.d.ts.map