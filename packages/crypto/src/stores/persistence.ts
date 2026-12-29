import { gcm } from "@noble/ciphers/aes.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { base64ToBytes, bytesToBase64, bytesToHex } from "@open-e2ee/signal-protocol-sdk/encoding";
import { MLS_CIPHERSUITE_NAME } from "@narayan-chat/shared";
import { nobleCryptoProvider, getCiphersuiteImpl } from "ts-mls";

type SdkBase64 = Parameters<typeof base64ToBytes>[0];
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const PERSISTENT_STORE_SCHEMA_VERSION = 1;

export class StoreCorruptionError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "StoreCorruptionError";
    this.code = code;
  }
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

export async function getVaultJson<T>(vault: EncryptedBlobVault, key: string): Promise<T | null> {
  const raw = await vault.getBytes(key);
  if (!raw) return null;
  try {
    return JSON.parse(textDecoder.decode(raw)) as T;
  } catch {
    throw new StoreCorruptionError("JSON_DECODE_FAILED", `Corrupted encrypted store entry: ${key}`);
  }
}

export async function setVaultJson<T>(vault: EncryptedBlobVault, key: string, value: T): Promise<void> {
  const encoded = textEncoder.encode(JSON.stringify(value));
  await vault.setBytes(key, encoded);
}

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

const ENVELOPE_MAGIC = new Uint8Array([0x4e, 0x43, 0x4b, 0x56]); // "NCKV"

function buildAad(namespace: string, version: number, key: string): Uint8Array {
  return textEncoder.encode(`narayan-vault:${version}:${namespace}:${key}`);
}

function getCsprngBytes(length: number): Uint8Array {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error("crypto.getRandomValues is unavailable on this runtime");
  }
  const out = new Uint8Array(length);
  cryptoObj.getRandomValues(out);
  return out;
}

export function createInMemoryRawBackingStore(): RawBackingStore {
  const map = new Map<string, Uint8Array>();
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

export interface WrappedKeyVault extends EncryptedBlobVault {
  getKeyVersion(): number;
  rotateKey(newKek: Uint8Array): Promise<{ rotatedEntries: number; newKeyVersion: number }>;
  verifyIntegrity(): Promise<{ ok: boolean; checkedEntries: number; corruptedKeys: string[] }>;
}

export function createWrappedKeyVault(params: {
  namespace: string;
  initialKek: Uint8Array;
  backing: RawBackingStore;
  schemaVersion?: number;
}): WrappedKeyVault {
  if (params.initialKek.length !== 32) {
    throw new Error("WrappedKeyVault KEK must be exactly 32 bytes (256 bits)");
  }
  let currentKek = new Uint8Array(params.initialKek);
  let keyVersion = 1;
  const schemaVersion = params.schemaVersion ?? PERSISTENT_STORE_SCHEMA_VERSION;

  const encryptRecord = (key: string, plaintext: Uint8Array, kek: Uint8Array): Uint8Array => {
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

  const decryptRecord = (key: string, blob: Uint8Array, kek: Uint8Array): Uint8Array => {
    if (blob.length < 17 + 16) {
      throw new StoreCorruptionError("TRUNCATED_RECORD", `Encrypted vault record is truncated: ${key}`);
    }
    for (let i = 0; i < 4; i++) {
      if (blob[i] !== ENVELOPE_MAGIC[i]) {
        throw new StoreCorruptionError("INVALID_MAGIC", `Invalid vault magic header for: ${key}`);
      }
    }
    const ver = blob[4]!;
    if (ver !== schemaVersion) {
      throw new StoreCorruptionError(
        "SCHEMA_VERSION_MISMATCH",
        `Vault schema mismatch for ${key}: expected ${schemaVersion}, got ${ver}`
      );
    }
    const iv = blob.subarray(5, 17);
    const ct = blob.subarray(17);
    const aad = buildAad(params.namespace, schemaVersion, key);
    try {
      return gcm(kek, iv, aad).decrypt(ct);
    } catch {
      throw new StoreCorruptionError(
        "DECRYPTION_AUTH_FAILED",
        `Authenticated decryption failed for vault record: ${key}`
      );
    }
  };

  return {
    kind: "wrapped-memory",
    getKeyVersion: () => keyVersion,
    async getBytes(key) {
      const raw = await params.backing.get(key);
      if (!raw) return null;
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
      const decryptedPairs: Array<[string, Uint8Array]> = [];
      for (const k of allKeys) {
        const raw = await params.backing.get(k);
        if (!raw) continue;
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
      const corruptedKeys: string[] = [];
      for (const k of allKeys) {
        try {
          const raw = await params.backing.get(k);
          if (raw) {
            const plain = decryptRecord(k, raw, currentKek);
            plain.fill(0);
          }
        } catch {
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
export async function runCryptoPrimitiveSelfTest(): Promise<CryptoSelfTestResult> {
  const errors: string[] = [];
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
    if (!hasGetRandomValues) throw new Error("crypto.getRandomValues missing");
    const a = new Uint8Array(32);
    const b = new Uint8Array(32);
    globalThis.crypto.getRandomValues(a);
    globalThis.crypto.getRandomValues(b);
    if (a.every((v) => v === 0) || bytesToHex(a) === bytesToHex(b)) {
      throw new Error("CSPRNG returned zero or repeated output");
    }
    checks.csprng = true;
  } catch (err) {
    errors.push(`csprng: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const digest = bytesToHex(sha256(textEncoder.encode("narayan-selftest")));
    if (digest.length !== 64) throw new Error("Invalid SHA-256 digest length");
    checks.sha256 = true;
  } catch (err) {
    errors.push(`sha256: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const key = getCsprngBytes(32);
    const iv = getCsprngBytes(12);
    const msg = textEncoder.encode("selftest-gcm");
    const ct = gcm(key, iv).encrypt(msg);
    const pt = gcm(key, iv).decrypt(ct);
    if (textDecoder.decode(pt) !== "selftest-gcm") throw new Error("AES-256-GCM mismatch");
    checks.aes256Gcm = true;
  } catch (err) {
    errors.push(`aes256Gcm: ${err instanceof Error ? err.message : String(err)}`);
  }

  const mlsProvider = hasWebCryptoSubtle ? "default" : "noble";
  try {
    const cs = await getCiphersuiteImpl(MLS_CIPHERSUITE_NAME, nobleCryptoProvider);
    if (!cs) throw new Error("Failed to initialize MLS ciphersuite with nobleCryptoProvider");
    checks.mlsCiphersuite = true;

    const kp = await cs.signature.keygen();
    const payload = textEncoder.encode("narayan-ed25519-check");
    const sig = await cs.signature.sign(kp.signKey, payload);
    const valid = await cs.signature.verify(kp.publicKey, payload, sig);
    if (!valid) throw new Error("Ed25519 signature verification returned false");
    checks.ed25519SignVerify = true;
  } catch (err) {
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

export function encodeBytesToBase64(bytes: Uint8Array): string {
  return bytesToBase64(bytes);
}

export function decodeBase64ToBytes(b64: string): Uint8Array {
  return base64ToBytes(b64 as SdkBase64);
}
