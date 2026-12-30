import { type EncryptedBlobVault } from "./persistence.js";
export interface WebEncryptedVaultOptions {
    databaseName?: string;
}
/**
 * Browser IndexedDB vault encrypted with a NON-EXTRACTABLE WebCrypto AES-GCM-256 CryptoKey.
 *
 * SECURITY BOUNDARY (honest assessment):
 * - The CryptoKey is generated with `extractable: false`, so JavaScript cannot call exportKey()
 *   to dump raw key bytes, and an offline copy of the encrypted_blobs store alone cannot be decrypted.
 * - However, IndexedDB lives in the same browser origin: script executing via XSS in the same
 *   origin could still invoke WebCrypto operations against that key handle.
 * - Therefore this vault is NOT an XSS defense by itself; combine with strict CSP and HttpOnly
 *   cookie refresh-token architecture (see docs/auth-cookie-architecture.md).
 */
export declare class WebEncryptedIndexedDbVault implements EncryptedBlobVault {
    readonly kind: "web-indexeddb-aesgcm";
    private readonly databaseName;
    private dbPromise;
    private keyPromise;
    constructor(options?: WebEncryptedVaultOptions);
    private openDb;
    private getOrCreateNonExtractableKey;
    private buildAad;
    getBytes(key: string): Promise<Uint8Array | null>;
    setBytes(key: string, value: Uint8Array): Promise<void>;
    delete(key: string): Promise<void>;
    keys(): Promise<string[]>;
    clear(): Promise<void>;
}
//# sourceMappingURL=webEncryptedVault.d.ts.map