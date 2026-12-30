import { StoreCorruptionError } from "./persistence.js";
const KEY_STORE_NAME = "master_keys";
const DATA_STORE_NAME = "encrypted_blobs";
const MASTER_KEY_ID = "narayan_web_wrapping_key_v1";
const textEncoder = new TextEncoder();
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
export class WebEncryptedIndexedDbVault {
    kind = "web-indexeddb-aesgcm";
    databaseName;
    dbPromise = null;
    keyPromise = null;
    constructor(options = {}) {
        this.databaseName = options.databaseName ?? "narayan_chat_e2ee_vault_v1";
    }
    openDb() {
        if (this.dbPromise)
            return this.dbPromise;
        if (typeof indexedDB === "undefined") {
            return Promise.reject(new Error("IndexedDB is unavailable in this environment"));
        }
        this.dbPromise = new Promise((resolve, reject) => {
            const req = indexedDB.open(this.databaseName, 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(KEY_STORE_NAME)) {
                    db.createObjectStore(KEY_STORE_NAME);
                }
                if (!db.objectStoreNames.contains(DATA_STORE_NAME)) {
                    db.createObjectStore(DATA_STORE_NAME);
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB vault"));
        });
        return this.dbPromise;
    }
    async getOrCreateNonExtractableKey() {
        if (this.keyPromise)
            return this.keyPromise;
        this.keyPromise = (async () => {
            const subtle = globalThis.crypto?.subtle;
            if (!subtle) {
                throw new Error("WebCrypto SubtleCrypto is required for WebEncryptedIndexedDbVault");
            }
            const db = await this.openDb();
            const existing = await new Promise((resolve, reject) => {
                const tx = db.transaction(KEY_STORE_NAME, "readonly");
                const req = tx.objectStore(KEY_STORE_NAME).get(MASTER_KEY_ID);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error ?? new Error("Failed reading master key handle"));
            });
            if (existing) {
                return existing;
            }
            // NON-EXTRACTABLE AES-256-GCM key: raw bytes cannot be exported via WebCrypto APIs
            const created = await subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
            await new Promise((resolve, reject) => {
                const tx = db.transaction(KEY_STORE_NAME, "readwrite");
                tx.objectStore(KEY_STORE_NAME).put(created, MASTER_KEY_ID);
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error ?? new Error("Failed storing non-extractable key handle"));
            });
            return created;
        })();
        return this.keyPromise;
    }
    buildAad(key) {
        const encoded = textEncoder.encode(`narayan-web-vault:v1:${this.databaseName}:${key}`);
        const out = new Uint8Array(new ArrayBuffer(encoded.byteLength));
        out.set(encoded);
        return out;
    }
    async getBytes(key) {
        const [db, cryptoKey] = await Promise.all([this.openDb(), this.getOrCreateNonExtractableKey()]);
        const record = await new Promise((resolve, reject) => {
            const tx = db.transaction(DATA_STORE_NAME, "readonly");
            const req = tx.objectStore(DATA_STORE_NAME).get(key);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
        });
        if (!record)
            return null;
        const ivCopy = new Uint8Array(new ArrayBuffer(record.iv.byteLength));
        ivCopy.set(record.iv);
        try {
            const plainBuffer = await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv: ivCopy, additionalData: this.buildAad(key) }, cryptoKey, record.ct);
            return new Uint8Array(plainBuffer);
        }
        catch {
            throw new StoreCorruptionError("WEB_VAULT_DECRYPT_FAILED", `Failed to decrypt IndexedDB record "${key}" (corrupted data or changed origin key)`);
        }
    }
    async setBytes(key, value) {
        const [db, cryptoKey] = await Promise.all([this.openDb(), this.getOrCreateNonExtractableKey()]);
        const iv = new Uint8Array(new ArrayBuffer(12));
        globalThis.crypto.getRandomValues(iv);
        const ptCopy = new Uint8Array(new ArrayBuffer(value.byteLength));
        ptCopy.set(value);
        const ct = await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: this.buildAad(key) }, cryptoKey, ptCopy);
        await new Promise((resolve, reject) => {
            const tx = db.transaction(DATA_STORE_NAME, "readwrite");
            tx.objectStore(DATA_STORE_NAME).put({ iv, ct }, key);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
        });
    }
    async delete(key) {
        const db = await this.openDb();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(DATA_STORE_NAME, "readwrite");
            tx.objectStore(DATA_STORE_NAME).delete(key);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed"));
        });
    }
    async keys() {
        const db = await this.openDb();
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(DATA_STORE_NAME, "readonly");
            const req = tx.objectStore(DATA_STORE_NAME).getAllKeys();
            req.onsuccess = () => resolve(req.result.map(String));
            req.onerror = () => reject(req.error ?? new Error("IndexedDB keys() failed"));
        });
    }
    async clear() {
        const db = await this.openDb();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(DATA_STORE_NAME, "readwrite");
            tx.objectStore(DATA_STORE_NAME).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error ?? new Error("IndexedDB clear() failed"));
        });
    }
}
//# sourceMappingURL=webEncryptedVault.js.map