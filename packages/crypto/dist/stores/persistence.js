import { gcm } from "@noble/ciphers/aes.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { base64ToBytes, bytesToBase64, bytesToHex } from "@open-e2ee/signal-protocol-sdk/encoding";
import { MLS_CIPHERSUITE_NAME } from "@narayan-chat/shared";
import { nobleCryptoProvider, getCiphersuiteImpl } from "ts-mls";
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
export const PERSISTENT_STORE_SCHEMA_VERSION = 1;
export class StoreCorruptionError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = "StoreCorruptionError";
        this.code = code;
    }
}
export async function getVaultJson(vault, key) {
    const raw = await vault.getBytes(key);
    if (!raw)
        return null;
    try {
        return JSON.parse(textDecoder.decode(raw));
    }
    catch {
        throw new StoreCorruptionError("JSON_DECODE_FAILED", `Corrupted encrypted store entry: ${key}`);
    }
}
export async function setVaultJson(vault, key, value) {
    const encoded = textEncoder.encode(JSON.stringify(value));
    await vault.setBytes(key, encoded);
}
const ENVELOPE_MAGIC = new Uint8Array([0x4e, 0x43, 0x4b, 0x56]); // "NCKV"
function buildAad(namespace, version, key) {
    return textEncoder.encode(`narayan-vault:${version}:${namespace}:${key}`);
}
function getCsprngBytes(length) {
    const cryptoObj = globalThis.crypto;
    if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
        throw new Error("crypto.getRandomValues is unavailable on this runtime");
    }
    const out = new Uint8Array(length);
    cryptoObj.getRandomValues(out);
    return out;
}
export function createInMemoryRawBackingStore() {
    const map = new Map();
    return {
        async get(key) {
            const v = map.get(key);
            return v ? new Uint8Array(v) : null;
        },
        async set(key, value) {
            map.set(key, new Uint8Array(value));
        },
        async delete(key) {
            map.delete(key);
        },
        async keys() {
            return Array.from(map.keys());
        },
        async clear() {
            map.clear();
        }
    };
}
export function createWrappedKeyVault(params) {
    if (params.initialKek.length !== 32) {
        throw new Error("WrappedKeyVault KEK must be exactly 32 bytes (256 bits)");
    }
    let currentKek = new Uint8Array(params.initialKek);
    let keyVersion = 1;
    const schemaVersion = params.schemaVersion ?? PERSISTENT_STORE_SCHEMA_VERSION;
    const encryptRecord = (key, plaintext, kek) => {
        const iv = getCsprngBytes(12);
        const aad = buildAad(params.namespace, schemaVersion, key);
        const ct = gcm(kek, iv, aad).encrypt(plaintext);
        const out = new Uint8Array(4 + 1 + 12 + ct.length);
        out.set(ENVELOPE_MAGIC, 0);
        out[4] = schemaVersion & 0xff;
        out.set(iv, 5);
        out.set(ct, 17);
        return out;
    };
    const decryptRecord = (key, blob, kek) => {
        if (blob.length < 17 + 16) {
            throw new StoreCorruptionError("TRUNCATED_RECORD", `Encrypted vault record is truncated: ${key}`);
        }
        for (let i = 0; i < 4; i++) {
            if (blob[i] !== ENVELOPE_MAGIC[i]) {
                throw new StoreCorruptionError("INVALID_MAGIC", `Invalid vault magic header for: ${key}`);
            }
        }
        const ver = blob[4];
        if (ver !== schemaVersion) {
            throw new StoreCorruptionError("SCHEMA_VERSION_MISMATCH", `Vault schema mismatch for ${key}: expected ${schemaVersion}, got ${ver}`);
        }
        const iv = blob.subarray(5, 17);
        const ct = blob.subarray(17);
        const aad = buildAad(params.namespace, schemaVersion, key);
        try {
            return gcm(kek, iv, aad).decrypt(ct);
        }
        catch {
            throw new StoreCorruptionError("DECRYPTION_AUTH_FAILED", `Authenticated decryption failed for vault record: ${key}`);
        }
    };
    return {
        kind: "wrapped-memory",
        getKeyVersion: () => keyVersion,
        async getBytes(key) {
            const raw = await params.backing.get(key);
            if (!raw)
                return null;
            return decryptRecord(key, raw, currentKek);
        },
        async setBytes(key, value) {
            const sealed = encryptRecord(key, value, currentKek);
            await params.backing.set(key, sealed);
        },
        async delete(key) {
            await params.backing.delete(key);
        },
        async keys() {
            return await params.backing.keys();
        },
        async clear() {
            await params.backing.clear();
        },
        async rotateKey(newKek) {
            if (newKek.length !== 32) {
                throw new Error("New KEK must be exactly 32 bytes (256 bits)");
            }
            const allKeys = await params.backing.keys();
            const decryptedPairs = [];
            for (const k of allKeys) {
                const raw = await params.backing.get(k);
                if (!raw)
                    continue;
                decryptedPairs.push([k, decryptRecord(k, raw, currentKek)]);
            }
            const nextKek = new Uint8Array(newKek);
            for (const [k, plain] of decryptedPairs) {
                await params.backing.set(k, encryptRecord(k, plain, nextKek));
                plain.fill(0);
            }
            currentKek.fill(0);
            currentKek = nextKek;
            keyVersion += 1;
            return { rotatedEntries: decryptedPairs.length, newKeyVersion: keyVersion };
        },
        async verifyIntegrity() {
            const allKeys = await params.backing.keys();
            const corruptedKeys = [];
            for (const k of allKeys) {
                try {
                    const raw = await params.backing.get(k);
                    if (raw) {
                        const plain = decryptRecord(k, raw, currentKek);
                        plain.fill(0);
                    }
                }
                catch {
                    corruptedKeys.push(k);
                }
            }
            return {
                ok: corruptedKeys.length === 0,
                checkedEntries: allKeys.length,
                corruptedKeys
            };
        }
    };
}
/**
 * Runtime self-test designed for Android Hermes & Web startup.
 * Verifies required primitives actually execute before enabling E2EE — never assumes
 * expo-crypto provides full WebCrypto SubtleCrypto.
 */
export async function runCryptoPrimitiveSelfTest() {
    const errors = [];
    const hasGetRandomValues = typeof globalThis.crypto?.getRandomValues === "function";
    const hasWebCryptoSubtle = typeof globalThis.crypto?.subtle?.digest === "function";
    const checks = {
        csprng: false,
        sha256: false,
        aes256Gcm: false,
        mlsCiphersuite: false,
        ed25519SignVerify: false
    };
    try {
        if (!hasGetRandomValues)
            throw new Error("crypto.getRandomValues missing");
        const a = new Uint8Array(32);
        const b = new Uint8Array(32);
        globalThis.crypto.getRandomValues(a);
        globalThis.crypto.getRandomValues(b);
        if (a.every((v) => v === 0) || bytesToHex(a) === bytesToHex(b)) {
            throw new Error("CSPRNG returned zero or repeated output");
        }
        checks.csprng = true;
    }
    catch (err) {
        errors.push(`csprng: ${err instanceof Error ? err.message : String(err)}`);
    }
    try {
        const digest = bytesToHex(sha256(textEncoder.encode("narayan-selftest")));
        if (digest.length !== 64)
            throw new Error("Invalid SHA-256 digest length");
        checks.sha256 = true;
    }
    catch (err) {
        errors.push(`sha256: ${err instanceof Error ? err.message : String(err)}`);
    }
    try {
        const key = getCsprngBytes(32);
        const iv = getCsprngBytes(12);
        const msg = textEncoder.encode("selftest-gcm");
        const ct = gcm(key, iv).encrypt(msg);
        const pt = gcm(key, iv).decrypt(ct);
        if (textDecoder.decode(pt) !== "selftest-gcm")
            throw new Error("AES-256-GCM mismatch");
        checks.aes256Gcm = true;
    }
    catch (err) {
        errors.push(`aes256Gcm: ${err instanceof Error ? err.message : String(err)}`);
    }
    const mlsProvider = hasWebCryptoSubtle ? "default" : "noble";
    try {
        const cs = await getCiphersuiteImpl(MLS_CIPHERSUITE_NAME, nobleCryptoProvider);
        if (!cs)
            throw new Error("Failed to initialize MLS ciphersuite with nobleCryptoProvider");
        checks.mlsCiphersuite = true;
        const kp = await cs.signature.keygen();
        const payload = textEncoder.encode("narayan-ed25519-check");
        const sig = await cs.signature.sign(kp.signKey, payload);
        const valid = await cs.signature.verify(kp.publicKey, payload, sig);
        if (!valid)
            throw new Error("Ed25519 signature verification returned false");
        checks.ed25519SignVerify = true;
    }
    catch (err) {
        errors.push(`mls/ed25519: ${err instanceof Error ? err.message : String(err)}`);
    }
    return {
        ok: errors.length === 0,
        runtime: {
            hasGetRandomValues,
            hasWebCryptoSubtle,
            mlsProvider
        },
        checks,
        errors
    };
}
export function encodeBytesToBase64(bytes) {
    return bytesToBase64(bytes);
}
export function decodeBase64ToBytes(b64) {
    return base64ToBytes(b64);
}
//# sourceMappingURL=persistence.js.map