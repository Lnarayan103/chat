import { gcm } from "@noble/ciphers/aes.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { base64ToBytes, bytesToBase64, bytesToHex } from "@open-e2ee/signal-protocol-sdk/encoding";
import {
  DEFAULT_MEDIA_CHUNK_SIZE,
  MEDIA_ALLOWED_MIMES,
  MEDIA_SIZE_LIMITS_BYTES,
  type EncryptedMediaDescriptor,
  type MediaCategory
} from "@narayan-chat/shared";

const MAGIC = new Uint8Array([0x4e, 0x43, 0x4d, 0x43]); // "NCMC"
const CONTAINER_VERSION = 1;
const HEADER_SIZE = 16;

const CATEGORY_CODE: Record<MediaCategory, number> = {
  image: 1,
  video: 2,
  document: 3,
  voice: 4
};

type SdkBase64 = Parameters<typeof base64ToBytes>[0];

function toBase64(bytes: Uint8Array): string {
  return bytesToBase64(bytes);
}

function fromBase64(value: string): Uint8Array {
  return base64ToBytes(value as SdkBase64);
}

function randomBytes(length: number): Uint8Array {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error("Secure CSPRNG (crypto.getRandomValues) is unavailable");
  }
  const out = new Uint8Array(length);
  cryptoObj.getRandomValues(out);
  return out;
}

function writeUint32BE(target: Uint8Array, offset: number, value: number): void {
  const view = new DataView(target.buffer, target.byteOffset, target.byteLength);
  view.setUint32(offset, value >>> 0, false);
}

function readUint32BE(source: Uint8Array, offset: number): number {
  const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
  return view.getUint32(offset, false);
}

function deriveChunkNonce(noncePrefix: Uint8Array, chunkIndex: number): Uint8Array {
  if (noncePrefix.length !== 4) {
    throw new Error("Invalid noncePrefix length; expected 4 bytes");
  }
  // 96-bit (12-byte) AES-GCM nonce: [4-byte random prefix][8-byte big-endian chunk counter]
  const nonce = new Uint8Array(12);
  nonce.set(noncePrefix, 0);
  const view = new DataView(nonce.buffer, nonce.byteOffset, nonce.byteLength);
  view.setBigUint64(4, BigInt(chunkIndex), false);
  return nonce;
}

function buildChunkAAD(
  categoryCode: number,
  chunkIndex: number,
  chunkCount: number,
  isFinal: boolean
): Uint8Array {
  // Bind every chunk to magic, version, category, index, total count, and finality (blocks reorder/truncation/swap)
  const aad = new Uint8Array(15);
  aad.set(MAGIC, 0);
  aad[4] = CONTAINER_VERSION;
  aad[5] = categoryCode;
  writeUint32BE(aad, 6, chunkIndex);
  writeUint32BE(aad, 10, chunkCount);
  aad[14] = isFinal ? 1 : 0;
  return aad;
}

function startsWith(bytes: Uint8Array, signature: ArrayLike<number>, offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

/**
 * Inspects real magic bytes of media content to reject spoofed extensions / MIME types
 * strictly on the client before encryption (server only ever sees opaque ciphertext).
 */
export function detectMediaMimeFromBytes(bytes: Uint8Array): string | null {
  // Images
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }

  // PDF
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";

  // DOCX (ZIP PK container)
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  // OGG / Opus voice
  if (startsWith(bytes, [0x4f, 0x67, 0x67, 0x53])) return "audio/ogg";

  // WebM audio/video container
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return "audio/webm";

  // WAV
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x41, 0x56, 0x45], 8)) {
    return "audio/wav";
  }

  // ISO BMFF (MP4 / M4A): "ftyp" at byte offset 4
  if (startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4)) {
    return "video/mp4";
  }

  return null;
}

export function validateMediaContent(
  bytes: Uint8Array,
  category: MediaCategory,
  declaredMimeType?: string
): string {
  if (bytes.byteLength === 0) {
    throw new Error("Media content cannot be empty");
  }
  if (bytes.byteLength > MEDIA_SIZE_LIMITS_BYTES[category]) {
    throw new Error(`Media exceeds max size limit for category "${category}"`);
  }

  const detected = detectMediaMimeFromBytes(bytes);
  if (!detected) {
    throw new Error("Unrecognized or unsupported media file format");
  }

  // Allow MP4/M4A container bytes ("video/mp4") for voice messages when declared as "audio/mp4"
  const effectiveMime =
    category === "voice" && detected === "video/mp4" && declaredMimeType === "audio/mp4"
      ? "audio/mp4"
      : detected;

  if (!MEDIA_ALLOWED_MIMES[category].includes(effectiveMime)) {
    throw new Error(`Detected MIME type "${effectiveMime}" is not allowed for category "${category}"`);
  }

  if (declaredMimeType && declaredMimeType !== effectiveMime) {
    throw new Error(
      `Declared MIME type "${declaredMimeType}" does not match actual content "${effectiveMime}"`
    );
  }

  return effectiveMime;
}

export interface EncryptMediaOptions {
  bytes: Uint8Array;
  category: MediaCategory;
  declaredMimeType?: string;
  fileName?: string;
  durationMs?: number;
  waveform?: number[];
  chunkSize?: number;
}

export interface EncryptedMediaResult {
  ciphertext: Uint8Array;
  ciphertextSha256: string;
  ciphertextSize: number;
  key: string; // base64 32-byte key (keep strictly client-side / inside E2EE message)
  noncePrefix: string; // base64 4-byte random prefix
  chunkSize: number;
  chunkCount: number;
  mimeType: string;
  category: MediaCategory;
  fileName?: string;
  durationMs?: number;
  waveform?: number[];
}

export class MediaIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MediaIntegrityError";
  }
}

/**
 * Encrypts a media buffer using chunked AES-256-GCM (@noble/ciphers) with unique
 * per-file 256-bit key, unique per-chunk 96-bit nonce, and authenticated chunk AAD.
 */
export function encryptMedia(options: EncryptMediaOptions): EncryptedMediaResult {
  const mimeType = validateMediaContent(options.bytes, options.category, options.declaredMimeType);
  const chunkSize = options.chunkSize ?? DEFAULT_MEDIA_CHUNK_SIZE;
  if (!Number.isInteger(chunkSize) || chunkSize < 1024 || chunkSize > 4 * 1024 * 1024) {
    throw new Error("chunkSize must be between 1024 and 4194304 bytes");
  }

  const key = randomBytes(32);
  const noncePrefix = randomBytes(4);
  const categoryCode = CATEGORY_CODE[options.category];
  const chunkCount = Math.ceil(options.bytes.byteLength / chunkSize);

  const encryptedChunks: Uint8Array[] = [];
  let totalLength = HEADER_SIZE;

  for (let i = 0; i < chunkCount; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, options.bytes.byteLength);
    const slice = options.bytes.subarray(start, end);
    const isFinal = i === chunkCount - 1;
    const nonce = deriveChunkNonce(noncePrefix, i);
    const aad = buildChunkAAD(categoryCode, i, chunkCount, isFinal);
    const cipher = gcm(key, nonce, aad);
    const ct = cipher.encrypt(slice);
    encryptedChunks.push(ct);
    totalLength += 4 + ct.byteLength;
  }

  const output = new Uint8Array(totalLength);
  output.set(MAGIC, 0);
  output[4] = CONTAINER_VERSION;
  output[5] = categoryCode;
  output[6] = 0;
  output[7] = 0;
  writeUint32BE(output, 8, chunkSize);
  writeUint32BE(output, 12, chunkCount);

  let offset = HEADER_SIZE;
  for (const ct of encryptedChunks) {
    writeUint32BE(output, offset, ct.byteLength);
    offset += 4;
    output.set(ct, offset);
    offset += ct.byteLength;
  }

  const digest = bytesToHex(sha256(output));

  // Best-effort zeroization of raw key copy
  const keyBase64 = toBase64(key);
  const prefixBase64 = toBase64(noncePrefix);
  key.fill(0);
  noncePrefix.fill(0);

  return {
    ciphertext: output,
    ciphertextSha256: digest,
    ciphertextSize: output.byteLength,
    key: keyBase64,
    noncePrefix: prefixBase64,
    chunkSize,
    chunkCount,
    mimeType,
    category: options.category,
    ...(options.fileName ? { fileName: options.fileName } : {}),
    ...(options.durationMs !== undefined ? { durationMs: options.durationMs } : {}),
    ...(options.waveform ? { waveform: options.waveform } : {})
  };
}

/**
 * Verifies container SHA-256 digest, header consistency, per-chunk AAD, and decrypts
 * chunked AES-256-GCM ciphertext back to original plaintext bytes.
 */
export function decryptMedia(
  ciphertext: Uint8Array,
  descriptor: Pick<
    EncryptedMediaDescriptor,
    "key" | "noncePrefix" | "category" | "chunkSize" | "chunkCount" | "ciphertextSha256"
  >
): Uint8Array {
  if (ciphertext.byteLength < HEADER_SIZE) {
    throw new MediaIntegrityError("Encrypted media container is truncated");
  }

  const actualDigest = bytesToHex(sha256(ciphertext));
  if (actualDigest !== descriptor.ciphertextSha256) {
    throw new MediaIntegrityError("Ciphertext SHA-256 integrity verification failed");
  }

  if (!startsWith(ciphertext, MAGIC, 0)) {
    throw new MediaIntegrityError("Invalid encrypted media magic header");
  }
  if (ciphertext[4] !== CONTAINER_VERSION) {
    throw new MediaIntegrityError(`Unsupported encrypted media version: ${ciphertext[4]}`);
  }

  const expectedCategoryCode = CATEGORY_CODE[descriptor.category];
  if (ciphertext[5] !== expectedCategoryCode) {
    throw new MediaIntegrityError("Media category mismatch in authenticated header");
  }

  const chunkSize = readUint32BE(ciphertext, 8);
  const chunkCount = readUint32BE(ciphertext, 12);
  if (chunkSize !== descriptor.chunkSize || chunkCount !== descriptor.chunkCount || chunkCount === 0) {
    throw new MediaIntegrityError("Header chunk metadata mismatch");
  }

  const key = fromBase64(descriptor.key);
  const noncePrefix = fromBase64(descriptor.noncePrefix);
  if (key.length !== 32 || noncePrefix.length !== 4) {
    key.fill(0);
    noncePrefix.fill(0);
    throw new MediaIntegrityError("Invalid decryption key or nonce prefix length");
  }

  try {
    const plaintextChunks: Uint8Array[] = [];
    let offset = HEADER_SIZE;
    let totalPlaintextLen = 0;

    for (let i = 0; i < chunkCount; i++) {
      if (offset + 4 > ciphertext.byteLength) {
        throw new MediaIntegrityError(`Missing length prefix for chunk ${i}`);
      }
      const ctLen = readUint32BE(ciphertext, offset);
      offset += 4;
      if (ctLen < 16 || offset + ctLen > ciphertext.byteLength) {
        throw new MediaIntegrityError(`Corrupted or truncated chunk ${i}`);
      }

      const ct = ciphertext.subarray(offset, offset + ctLen);
      offset += ctLen;

      const isFinal = i === chunkCount - 1;
      const nonce = deriveChunkNonce(noncePrefix, i);
      const aad = buildChunkAAD(expectedCategoryCode, i, chunkCount, isFinal);
      const cipher = gcm(key, nonce, aad);
      const pt = cipher.decrypt(ct);
      plaintextChunks.push(pt);
      totalPlaintextLen += pt.byteLength;
    }

    if (offset !== ciphertext.byteLength) {
      throw new MediaIntegrityError("Unexpected trailing bytes in encrypted media container");
    }

    const result = new Uint8Array(totalPlaintextLen);
    let outOffset = 0;
    for (const pt of plaintextChunks) {
      result.set(pt, outOffset);
      outOffset += pt.byteLength;
    }
    return result;
  } catch (err) {
    if (err instanceof MediaIntegrityError) {
      throw err;
    }
    throw new MediaIntegrityError("Authenticated decryption failed (wrong key or tampered data)");
  } finally {
    key.fill(0);
    noncePrefix.fill(0);
  }
}

export function encryptVoiceMessage(options: {
  audioBytes: Uint8Array;
  declaredMimeType?: string;
  durationMs: number;
  waveform?: number[];
  chunkSize?: number;
}): EncryptedMediaResult {
  return encryptMedia({
    bytes: options.audioBytes,
    category: "voice",
    declaredMimeType: options.declaredMimeType,
    durationMs: options.durationMs,
    waveform: options.waveform,
    chunkSize: options.chunkSize
  });
}

export function decryptVoiceMessage(
  ciphertext: Uint8Array,
  descriptor: EncryptedMediaDescriptor
): { audioBytes: Uint8Array; mimeType: string; durationMs?: number; waveform?: number[] } {
  const audioBytes = decryptMedia(ciphertext, descriptor);
  return {
    audioBytes,
    mimeType: descriptor.mimeType,
    ...(descriptor.durationMs !== undefined ? { durationMs: descriptor.durationMs } : {}),
    ...(descriptor.waveform ? { waveform: descriptor.waveform } : {})
  };
}

export function buildMediaDescriptor(params: {
  attachmentId: string;
  scope: "private" | "group";
  targetId: string;
  encrypted: EncryptedMediaResult;
}): EncryptedMediaDescriptor {
  return {
    version: 1,
    attachmentId: params.attachmentId,
    scope: params.scope,
    targetId: params.targetId,
    category: params.encrypted.category,
    key: params.encrypted.key,
    noncePrefix: params.encrypted.noncePrefix,
    chunkSize: params.encrypted.chunkSize,
    chunkCount: params.encrypted.chunkCount,
    ciphertextSize: params.encrypted.ciphertextSize,
    ciphertextSha256: params.encrypted.ciphertextSha256,
    mimeType: params.encrypted.mimeType,
    ...(params.encrypted.fileName ? { fileName: params.encrypted.fileName } : {}),
    ...(params.encrypted.durationMs !== undefined
      ? { durationMs: params.encrypted.durationMs }
      : {}),
    ...(params.encrypted.waveform ? { waveform: params.encrypted.waveform } : {})
  };
}

export function serializeMediaDescriptorForE2EE(descriptor: EncryptedMediaDescriptor): string {
  return JSON.stringify({ kind: "narayan_media", descriptor });
}

export function parseMediaDescriptorFromE2EE(plaintext: string): EncryptedMediaDescriptor | null {
  try {
    const parsed = JSON.parse(plaintext) as { kind?: unknown; descriptor?: EncryptedMediaDescriptor };
    if (parsed?.kind !== "narayan_media" || !parsed.descriptor || parsed.descriptor.version !== 1) {
      return null;
    }
    return parsed.descriptor;
  } catch {
    return null;
  }
}

/** Platform-neutral voice recording/playback contracts for Phase 11 Web & Android clients. */
export interface VoiceRecordingResult {
  audioBytes: Uint8Array;
  mimeType: string;
  durationMs: number;
  waveform?: number[];
}

export interface VoiceRecorderAdapter {
  start(): Promise<void>;
  stop(): Promise<VoiceRecordingResult>;
  cancel(): Promise<void>;
}

export interface VoicePlayerAdapter {
  load(audioBytes: Uint8Array, mimeType: string): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  stop(): Promise<void>;
}
