import * as Crypto from "expo-crypto";
import { bytesToHex } from "@open-e2ee/signal-protocol-sdk/encoding";
import { runCryptoPrimitiveSelfTest, type CryptoSelfTestResult } from "@narayan-chat/crypto";

/**
 * Installs a CSPRNG `globalThis.crypto.getRandomValues` shim backed by `expo-crypto`
 * ONLY when Hermes does not already provide one.
 *
 * IMPORTANT:
 * - `expo-crypto` does NOT provide a full WebCrypto `SubtleCrypto` implementation.
 * - Therefore, on Hermes where `crypto.subtle` is absent, MLS uses `ts-mls`'s pure-JS
 *   `nobleCryptoProvider` (@noble/* primitives) and Signal uses `@open-e2ee/signal-protocol-sdk`.
 * - Always call `verifyHermesCryptoOrThrow()` before enabling E2EE messaging.
 */
export function ensureHermesCsprng(): void {
  const existing = (globalThis as { crypto?: Crypto }).crypto;
  if (existing && typeof existing.getRandomValues === "function") {
    return;
  }

  const getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
    if (array === null) {
      throw new TypeError("getRandomValues received null");
    }
    if (array.byteLength === 0) {
      return array;
    }
    if (array.byteLength > 65536) {
      throw new Error("QuotaExceededError: requested more than 65536 random bytes");
    }
    const random = Crypto.getRandomBytes(array.byteLength);
    const target = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    target.set(random);
    return array;
  };

  const randomUUID = (): `${string}-${string}-${string}-${string}-${string}` => {
    const uuid = Crypto.randomUUID();
    return uuid as `${string}-${string}-${string}-${string}-${string}`;
  };

  if (existing) {
    Object.defineProperty(existing, "getRandomValues", {
      value: getRandomValues,
      configurable: true
    });
    if (typeof existing.randomUUID !== "function") {
      Object.defineProperty(existing, "randomUUID", {
        value: randomUUID,
        configurable: true
      });
    }
  } else {
    Object.defineProperty(globalThis, "crypto", {
      value: {
        getRandomValues,
        randomUUID
      },
      configurable: true
    });
  }
}

/**
 * Generates exact 32-byte (256-bit) cryptographically random bytes via `expo-crypto`.
 */
export async function generateRandomKey32(): Promise<Uint8Array> {
  const bytes = await Crypto.getRandomBytesAsync(32);
  if (bytes.length !== 32 || bytes.every((b) => b === 0)) {
    throw new Error("CSPRNG returned invalid 256-bit key material");
  }
  return new Uint8Array(bytes);
}

export function keyBytesToHex(bytes: Uint8Array): string {
  return bytesToHex(bytes);
}

export function hexToKeyBytes(hex: string): Uint8Array {
  const normalized = hex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) {
    throw new Error("Stored SQLCipher key must be exactly 64 hex characters (32 bytes)");
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function runHermesCryptoSelfTest(): Promise<CryptoSelfTestResult> {
  ensureHermesCsprng();
  return await runCryptoPrimitiveSelfTest();
}
