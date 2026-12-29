import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MediaIntegrityError,
  buildMediaDescriptor,
  decryptMedia,
  decryptVoiceMessage,
  encryptMedia,
  encryptVoiceMessage,
  parseMediaDescriptorFromE2EE,
  serializeMediaDescriptorForE2EE,
  validateMediaContent
} from "@narayan-chat/crypto";
import { requestMediaUploadUrlSchema, requestVoiceUploadUrlSchema } from "@narayan-chat/shared";

function makeBytes(header: number[], totalSize: number): Uint8Array {
  const out = new Uint8Array(totalSize);
  out.set(header, 0);
  for (let i = header.length; i < totalSize; i++) {
    out[i] = (i * 37 + 13) & 0xff;
  }
  return out;
}

const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_HEADER = [0xff, 0xd8, 0xff, 0xe0];
const MP4_HEADER = [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d];
const PDF_HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37];
const OGG_HEADER = [0x4f, 0x67, 0x67, 0x53, 0x00, 0x02];

describe("Phase 08 chunked AES-256-GCM media & voice encryption unit tests", () => {
  it("encrypts and decrypts image, video, PDF, and voice notes across multiple chunks", () => {
    const img = makeBytes(PNG_HEADER, 4096);
    const encImg = encryptMedia({
      bytes: img,
      category: "image",
      declaredMimeType: "image/png",
      fileName: "photo.png",
      chunkSize: 1024
    });
    assert.equal(encImg.chunkCount, 4);
    assert.equal(encImg.mimeType, "image/png");
    assert.deepEqual(decryptMedia(encImg.ciphertext, encImg), img);

    const video = makeBytes(MP4_HEADER, 9500);
    const encVideo = encryptMedia({
      bytes: video,
      category: "video",
      declaredMimeType: "video/mp4",
      chunkSize: 2048
    });
    assert.equal(encVideo.chunkCount, 5);
    assert.deepEqual(decryptMedia(encVideo.ciphertext, encVideo), video);

    const pdf = makeBytes(PDF_HEADER, 5200);
    const encPdf = encryptMedia({
      bytes: pdf,
      category: "document",
      declaredMimeType: "application/pdf",
      chunkSize: 1024
    });
    assert.equal(encPdf.chunkCount, 6);
    assert.deepEqual(decryptMedia(encPdf.ciphertext, encPdf), pdf);

    const voice = makeBytes(OGG_HEADER, 3300);
    const encVoice = encryptVoiceMessage({
      audioBytes: voice,
      declaredMimeType: "audio/ogg",
      durationMs: 4250,
      waveform: [0.1, 0.5, 0.9, 0.3],
      chunkSize: 1024
    });
    const desc = buildMediaDescriptor({
      attachmentId: "att-123",
      scope: "private",
      targetId: "conv-123",
      encrypted: encVoice
    });
    const e2eeRoundTrip = parseMediaDescriptorFromE2EE(serializeMediaDescriptorForE2EE(desc));
    assert.ok(e2eeRoundTrip);
    const decVoice = decryptVoiceMessage(encVoice.ciphertext, e2eeRoundTrip);
    assert.deepEqual(decVoice.audioBytes, voice);
    assert.equal(decVoice.durationMs, 4250);
    assert.deepEqual(decVoice.waveform, [0.1, 0.5, 0.9, 0.3]);
  });

  it("uses unique random keys and nonce prefixes for every encryption", () => {
    const img = makeBytes(JPEG_HEADER, 2048);
    const a = encryptMedia({ bytes: img, category: "image", chunkSize: 1024 });
    const b = encryptMedia({ bytes: img, category: "image", chunkSize: 1024 });
    assert.notEqual(a.key, b.key);
    assert.notEqual(a.noncePrefix, b.noncePrefix);
    assert.notEqual(a.ciphertextSha256, b.ciphertextSha256);
  });

  it("rejects spoofed MIME content and forbidden server metadata fields", () => {
    const fakePdf = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    assert.throws(() => validateMediaContent(fakePdf, "document", "application/pdf"));

    const validJpeg = makeBytes(JPEG_HEADER, 64);
    assert.throws(() => validateMediaContent(validJpeg, "document", "application/pdf"));

    const basePayload = {
      scope: "private",
      conversationId: "676f1234567890abcdef1234",
      category: "image",
      clientUploadId: "upload-0001",
      encryptedSize: 1024,
      ciphertextSha256: "a".repeat(64)
    };
    assert.equal(requestMediaUploadUrlSchema.safeParse(basePayload).success, true);

    for (const forbidden of [
      { key: "secret" },
      { noncePrefix: "abcd" },
      { fileName: "secret.jpg" },
      { mimeType: "image/jpeg" },
      { thumbnail: "base64..." }
    ]) {
      assert.equal(
        requestMediaUploadUrlSchema.safeParse({ ...basePayload, ...forbidden }).success,
        false,
        `Expected rejection for ${Object.keys(forbidden)[0]}`
      );
    }

    assert.equal(
      requestVoiceUploadUrlSchema.safeParse({
        scope: "private",
        conversationId: "676f1234567890abcdef1234",
        clientUploadId: "voice-0001",
        encryptedSize: 512,
        ciphertextSha256: "b".repeat(64),
        durationMs: 1200
      }).success,
      false
    );
  });

  it("rejects tampered ciphertext, truncated blobs, and wrong decryption keys", () => {
    const pdf = makeBytes(PDF_HEADER, 3000);
    const enc = encryptMedia({ bytes: pdf, category: "document", chunkSize: 1024 });
    const other = encryptMedia({ bytes: pdf, category: "document", chunkSize: 1024 });

    // Flip 1 byte in ciphertext
    const tampered = new Uint8Array(enc.ciphertext);
    tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0xff;
    assert.throws(() => decryptMedia(tampered, enc), MediaIntegrityError);

    // Truncate blob
    assert.throws(
      () => decryptMedia(enc.ciphertext.subarray(0, enc.ciphertext.length - 20), enc),
      MediaIntegrityError
    );

    // Wrong key (from another encryption of identical plaintext)
    assert.throws(
      () => decryptMedia(enc.ciphertext, { ...enc, key: other.key, noncePrefix: other.noncePrefix }),
      MediaIntegrityError
    );
  });
});
