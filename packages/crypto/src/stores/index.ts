/**
 * Device-local key storage helpers.
 *
 * Production deployments MUST use encrypted platform-native storage:
 * - Android (Expo / React Native): @open-e2ee/signal-protocol-sdk/local/store/expo
 *   with expo-sqlite (SQLCipher) and ExpoSecureStoreSignalProtocolSecretVault (Android Keystore).
 * - Web (React + Vite): @open-e2ee/signal-protocol-sdk/local/store/web-sqlite (OPFS)
 *   with IndexedDbSignalProtocolStore fallback.
 * - Tests / local dev only: InMemorySignalProtocolStore (ephemeral, NOT for production).
 *
 * Private encryption keys MUST NEVER be sent to the Narayan Chat backend.
 */
export {
  InMemorySignalProtocolStore,
  type SignalProtocolLocalStore
} from "@open-e2ee/signal-protocol-sdk/local/store";
