export declare const PERSISTENT_STORE_SCHEMA_VERSION = 1;
export declare class StoreCorruptionError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
/**
 * Platform-agnostic encrypted key-value vault contract used to persist
 * serialized MLS group states, local private KeyPackages, and client metadata.
 */
export interface EncryptedBlobVault {
    readonly kind: "web-indexeddb-aesgcm" | "android-sqlcipher" | "wrapped-memory";
    getBytes(key: string): Promise<Uint8Array | null>;
    setBytes(key: string, value: Uint8Array): Promise<void>;
    delete(key: string): Promise<void>;
    keys(): Promise<string[]>;
    clear(): Promise<void>;
}
export declare function getVaultJson<T>(vault: EncryptedBlobVault, key: string): Promise<T | null>;
export declare function setVaultJson<T>(vault: EncryptedBlobVault, key: string, value: T): Promise<void>;
/**
 * Versioned envelope-encrypted vault backed by any raw byte map/adapter.
 * - Uses audited @noble/ciphers/aes.js (AES-256-GCM) with fresh 96-bit CSPRNG IV per write.
 * - Binds AAD = [namespace, schemaVersion, key] to prevent record-swapping attacks.
 * - Supports seamless KEK rotation via rotateKey(newKekBytes) without losing stored E2EE state.
 * - Detects corrupted ciphertext, wrong key, or schema mismatch fail-closed.
 */
export interface RawBackingStore {
    get(key: string): Promise<Uint8Array | null>;
    set(key: string, value: Uint8Array): Promise<void>;
    delete(key: string): Promise<void>;
    keys(): Promise<string[]>;
    clear(): Promise<void>;
}
export declare function createInMemoryRawBackingStore(): RawBackingStore;
export interface WrappedKeyVault extends EncryptedBlobVault {
    getKeyVersion(): number;
    rotateKey(newKek: Uint8Array): Promise<{
        rotatedEntries: number;
        newKeyVersion: number;
    }>;
    verifyIntegrity(): Promise<{
        ok: boolean;
        checkedEntries: number;
        corruptedKeys: string[];
    }>;
}
export declare function createWrappedKeyVault(params: {
    namespace: string;
    initialKek: Uint8Array;
    backing: RawBackingStore;
    schemaVersion?: number;
}): WrappedKeyVault;
export interface CryptoSelfTestResult {
    ok: boolean;
    runtime: {
        hasGetRandomValues: boolean;
        hasWebCryptoSubtle: boolean;
        mlsProvider: "noble" | "default";
    };
    checks: {
        csprng: boolean;
        sha256: boolean;
        aes256Gcm: boolean;
        mlsCiphersuite: boolean;
        ed25519SignVerify: boolean;
    };
    errors: string[];
}
/**
 * Runtime self-test designed for Android Hermes & Web startup.
 * Verifies required primitives actually execute before enabling E2EE — never assumes
 * expo-crypto provides full WebCrypto SubtleCrypto.
 */
export declare function runCryptoPrimitiveSelfTest(): Promise<CryptoSelfTestResult>;
export declare function encodeBytesToBase64(bytes: Uint8Array): string;
export declare function decodeBase64ToBytes(b64: string): Uint8Array;
//# sourceMappingURL=persistence.d.ts.map