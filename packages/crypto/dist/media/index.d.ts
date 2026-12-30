import { type EncryptedMediaDescriptor, type MediaCategory } from "@narayan-chat/shared";
/**
 * Inspects real magic bytes of media content to reject spoofed extensions / MIME types
 * strictly on the client before encryption (server only ever sees opaque ciphertext).
 */
export declare function detectMediaMimeFromBytes(bytes: Uint8Array): string | null;
export declare function validateMediaContent(bytes: Uint8Array, category: MediaCategory, declaredMimeType?: string): string;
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
    key: string;
    noncePrefix: string;
    chunkSize: number;
    chunkCount: number;
    mimeType: string;
    category: MediaCategory;
    fileName?: string;
    durationMs?: number;
    waveform?: number[];
}
export declare class MediaIntegrityError extends Error {
    constructor(message: string);
}
/**
 * Encrypts a media buffer using chunked AES-256-GCM (@noble/ciphers) with unique
 * per-file 256-bit key, unique per-chunk 96-bit nonce, and authenticated chunk AAD.
 */
export declare function encryptMedia(options: EncryptMediaOptions): EncryptedMediaResult;
/**
 * Verifies container SHA-256 digest, header consistency, per-chunk AAD, and decrypts
 * chunked AES-256-GCM ciphertext back to original plaintext bytes.
 */
export declare function decryptMedia(ciphertext: Uint8Array, descriptor: Pick<EncryptedMediaDescriptor, "key" | "noncePrefix" | "category" | "chunkSize" | "chunkCount" | "ciphertextSha256">): Uint8Array;
export declare function encryptVoiceMessage(options: {
    audioBytes: Uint8Array;
    declaredMimeType?: string;
    durationMs: number;
    waveform?: number[];
    chunkSize?: number;
}): EncryptedMediaResult;
export declare function decryptVoiceMessage(ciphertext: Uint8Array, descriptor: EncryptedMediaDescriptor): {
    audioBytes: Uint8Array;
    mimeType: string;
    durationMs?: number;
    waveform?: number[];
};
export declare function buildMediaDescriptor(params: {
    attachmentId: string;
    scope: "private" | "group";
    targetId: string;
    encrypted: EncryptedMediaResult;
}): EncryptedMediaDescriptor;
export declare function serializeMediaDescriptorForE2EE(descriptor: EncryptedMediaDescriptor): string;
export declare function parseMediaDescriptorFromE2EE(plaintext: string): EncryptedMediaDescriptor | null;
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
//# sourceMappingURL=index.d.ts.map