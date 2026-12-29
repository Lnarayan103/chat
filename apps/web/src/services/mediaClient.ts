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

function makeUploadId(prefix = "up"): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export function inferCategoryFromFile(file: File): MediaCategory {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "voice";
  return "document";
}

/**
 * Encrypts a file purely in the browser (unique per-file 256-bit AES-GCM key +
 * chunked NCMC container), uploads raw ciphertext directly to S3/RustFS presigned PUT URL,
 * marks upload complete, and returns the serialized E2EE descriptor to send inside a
 * Signal 1:1 or RFC 9420 MLS message envelope. Server NEVER sees plaintext, key, or filename.
 */
export async function encryptAndUploadMedia(params: {
  api: NarayanApiClient;
  scope: "private" | "group";
  targetId: string;
  file: File;
  category?: MediaCategory;
}): Promise<{ serializedE2EE: string; descriptor: EncryptedMediaDescriptor }> {
  const arrayBuffer = await params.file.arrayBuffer();
  const rawBytes = new Uint8Array(arrayBuffer);
  const category = params.category ?? inferCategoryFromFile(params.file);
  const detectedMime = detectMediaMimeFromBytes(rawBytes) ?? params.file.type;

  const encrypted = encryptMedia({
    bytes: rawBytes,
    category,
    declaredMimeType: detectedMime || undefined,
    fileName: params.file.name.slice(0, 120)
  });

  const clientUploadId = makeUploadId("media");
  const uploadMeta = await params.api.requestMediaUploadUrl({
    scope: params.scope,
    ...(params.scope === "private"
      ? { conversationId: params.targetId }
      : { groupId: params.targetId }),
    category,
    clientUploadId,
    encryptedSize: encrypted.ciphertextSize,
    ciphertextSha256: encrypted.ciphertextSha256
  });

  const putBody = new Uint8Array(encrypted.ciphertext.byteLength);
  putBody.set(encrypted.ciphertext);
  const putRes = await fetch(uploadMeta.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: putBody
  });
  if (!putRes.ok) {
    throw new Error(`Encrypted storage upload failed (HTTP ${putRes.status})`);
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

export async function encryptAndUploadVoice(params: {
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

  const clientUploadId = makeUploadId("voice");
  const uploadMeta = await params.api.requestVoiceUploadUrl({
    scope: params.scope,
    ...(params.scope === "private"
      ? { conversationId: params.targetId }
      : { groupId: params.targetId }),
    clientUploadId,
    encryptedSize: encrypted.ciphertextSize,
    ciphertextSha256: encrypted.ciphertextSha256
  });

  const putBody = new Uint8Array(encrypted.ciphertext.byteLength);
  putBody.set(encrypted.ciphertext);
  const putRes = await fetch(uploadMeta.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: putBody
  });
  if (!putRes.ok) {
    throw new Error(`Encrypted voice upload failed (HTTP ${putRes.status})`);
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

/**
 * Fetches an encrypted object via short-lived presigned download URL, verifies SHA-256 +
 * AES-256-GCM chunk AAD authentication, and returns a local Blob URL for rendering.
 */
export async function downloadAndDecryptMedia(
  api: NarayanApiClient,
  descriptor: EncryptedMediaDescriptor
): Promise<{ objectUrl: string; mimeType: string; fileName: string }> {
  const dl = await api.getMediaDownloadUrl(descriptor.attachmentId);
  const res = await fetch(dl.downloadUrl, { method: "GET" });
  if (!res.ok) {
    throw new Error(`Encrypted media download failed (HTTP ${res.status})`);
  }
  const ciphertext = new Uint8Array(await res.arrayBuffer());

  if (descriptor.category === "voice") {
    const voice = decryptVoiceMessage(ciphertext, descriptor);
    const copy = new Uint8Array(voice.audioBytes.byteLength);
    copy.set(voice.audioBytes);
    const blob = new Blob([copy], { type: voice.mimeType });
    return {
      objectUrl: URL.createObjectURL(blob),
      mimeType: voice.mimeType,
      fileName: descriptor.fileName ?? "voice-message.webm"
    };
  }

  const plaintext = decryptMedia(ciphertext, descriptor);
  const copy = new Uint8Array(plaintext.byteLength);
  copy.set(plaintext);
  const blob = new Blob([copy], { type: descriptor.mimeType });
  return {
    objectUrl: URL.createObjectURL(blob),
    mimeType: descriptor.mimeType,
    fileName: descriptor.fileName ?? "encrypted-file"
  };
}

export interface ActiveVoiceRecording {
  stop: () => Promise<{ audioBytes: Uint8Array; mimeType: string; durationMs: number }>;
  cancel: () => void;
}

export async function startBrowserVoiceRecording(): Promise<ActiveVoiceRecording> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    throw new Error("Voice recording is not supported in this browser");
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")
      ? "audio/ogg;codecs=opus"
      : "audio/webm";
  const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
  const chunks: Blob[] = [];
  const startedAt = Date.now();

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  recorder.start(200);

  const stopTracks = () => {
    for (const track of stream.getTracks()) track.stop();
  };

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        recorder.onstop = async () => {
          stopTracks();
          try {
            const blob = new Blob(chunks, { type: preferredMime.split(";")[0] ?? "audio/webm" });
            const audioBytes = new Uint8Array(await blob.arrayBuffer());
            resolve({
              audioBytes,
              mimeType: blob.type || "audio/webm",
              durationMs: Math.max(100, Date.now() - startedAt)
            });
          } catch (err) {
            reject(err);
          }
        };
        recorder.onerror = () => {
          stopTracks();
          reject(new Error("Voice recording failed"));
        };
        recorder.stop();
      }),
    cancel: () => {
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // ignore
      }
      stopTracks();
    }
  };
}
