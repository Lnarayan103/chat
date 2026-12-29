import type { NarayanApiClient } from "@narayan-chat/api-client";
import {
  buildMediaDescriptor,
  decryptMedia,
  decryptVoiceMessage,
  detectMediaMimeFromBytes,
  encryptMedia,
  encryptVoiceMessage,
  serializeMediaDescriptorForE2EE
} from "@narayan-chat/crypto";
import type { EncryptedMediaDescriptor, MediaCategory } from "@narayan-chat/shared";
import * as Crypto from "expo-crypto";

function makeUploadId(prefix: string): string {
  return `${prefix}_${Crypto.randomUUID().replace(/-/g, "")}`;
}

/**
 * Android client-side encrypted media & voice transfer service (Phase 11E).
 * Reuses the exact cross-platform `NCMC` v1 chunked AES-256-GCM container from
 * `@narayan-chat/crypto` so Web ↔ Android encrypted media & voice notes are
 * byte-for-byte interoperable.
 *
 * MEMORY NOTE: For files larger than ~25 MiB on budget Android devices, pair this
 * service with native streaming file I/O (expo-file-system chunk reads) in a dev build
 * to keep JS heap pressure bounded.
 */
export async function encryptAndUploadAndroidMedia(params: {
  api: NarayanApiClient;
  scope: "private" | "group";
  targetId: string;
  bytes: Uint8Array;
  category: MediaCategory;
  declaredMimeType?: string;
  fileName?: string;
}): Promise<{ serializedE2EE: string; descriptor: EncryptedMediaDescriptor }> {
  const mime = detectMediaMimeFromBytes(params.bytes) ?? params.declaredMimeType;
  const encrypted = encryptMedia({
    bytes: params.bytes,
    category: params.category,
    declaredMimeType: mime,
    fileName: params.fileName?.slice(0, 120)
  });

  const uploadMeta = await params.api.requestMediaUploadUrl({
    scope: params.scope,
    ...(params.scope === "private"
      ? { conversationId: params.targetId }
      : { groupId: params.targetId }),
    category: params.category,
    clientUploadId: makeUploadId("amedia"),
    encryptedSize: encrypted.ciphertextSize,
    ciphertextSha256: encrypted.ciphertextSha256
  });

  const putBody = new Uint8Array(encrypted.ciphertext.byteLength);
  putBody.set(encrypted.ciphertext);
  const res = await fetch(uploadMeta.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: putBody
  });
  if (!res.ok) {
    throw new Error(`Encrypted upload failed (HTTP ${res.status})`);
  }

  await params.api.completeMediaUpload({
    attachmentId: uploadMeta.attachment.id,
    ciphertextSha256: encrypted.ciphertextSha256
  });

  const descriptor = buildMediaDescriptor({
    attachmentId: uploadMeta.attachment.id,
    scope: params.scope,
    targetId: params.targetId,
    encrypted
  });

  return {
    serializedE2EE: serializeMediaDescriptorForE2EE(descriptor),
    descriptor
  };
}

export async function encryptAndUploadAndroidVoice(params: {
  api: NarayanApiClient;
  scope: "private" | "group";
  targetId: string;
  audioBytes: Uint8Array;
  mimeType: string;
  durationMs: number;
}): Promise<{ serializedE2EE: string; descriptor: EncryptedMediaDescriptor }> {
  const encrypted = encryptVoiceMessage({
    audioBytes: params.audioBytes,
    declaredMimeType: params.mimeType,
    durationMs: Math.max(100, Math.round(params.durationMs))
  });

  const uploadMeta = await params.api.requestVoiceUploadUrl({
    scope: params.scope,
    ...(params.scope === "private"
      ? { conversationId: params.targetId }
      : { groupId: params.targetId }),
    clientUploadId: makeUploadId("avoice"),
    encryptedSize: encrypted.ciphertextSize,
    ciphertextSha256: encrypted.ciphertextSha256
  });

  const putBody = new Uint8Array(encrypted.ciphertext.byteLength);
  putBody.set(encrypted.ciphertext);
  const res = await fetch(uploadMeta.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: putBody
  });
  if (!res.ok) {
    throw new Error(`Encrypted voice upload failed (HTTP ${res.status})`);
  }

  await params.api.completeMediaUpload({
    attachmentId: uploadMeta.attachment.id,
    ciphertextSha256: encrypted.ciphertextSha256
  });

  const descriptor = buildMediaDescriptor({
    attachmentId: uploadMeta.attachment.id,
    scope: params.scope,
    targetId: params.targetId,
    encrypted
  });

  return {
    serializedE2EE: serializeMediaDescriptorForE2EE(descriptor),
    descriptor
  };
}

export async function downloadAndDecryptAndroidMedia(
  api: NarayanApiClient,
  descriptor: EncryptedMediaDescriptor
): Promise<{ bytes: Uint8Array; mimeType: string; fileName: string }> {
  const dl = await api.getMediaDownloadUrl(descriptor.attachmentId);
  const res = await fetch(dl.downloadUrl, { method: "GET" });
  if (!res.ok) {
    throw new Error(`Encrypted download failed (HTTP ${res.status})`);
  }
  const ciphertext = new Uint8Array(await res.arrayBuffer());

  if (descriptor.category === "voice") {
    const voice = decryptVoiceMessage(ciphertext, descriptor);
    return {
      bytes: voice.audioBytes,
      mimeType: voice.mimeType,
      fileName: descriptor.fileName ?? "voice-note.m4a"
    };
  }

  return {
    bytes: decryptMedia(ciphertext, descriptor),
    mimeType: descriptor.mimeType,
    fileName: descriptor.fileName ?? "encrypted-file"
  };
}
