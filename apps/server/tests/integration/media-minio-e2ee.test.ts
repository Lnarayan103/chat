import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import {
  NarayanE2EEClient,
  NarayanMlsClient,
  buildMediaDescriptor,
  decryptMedia,
  decryptVoiceMessage,
  encryptMedia,
  encryptVoiceMessage,
  parseMediaDescriptorFromE2EE,
  serializeMediaDescriptorForE2EE
} from "@narayan-chat/crypto";
import {
  type AttachmentRecordDTO,
  type AuthSessionResponse,
  type ClaimedMlsKeyPackageDTO,
  type ClaimedPreKeyBundleDTO,
  type ConversationDTO,
  type GroupDTO,
  type MediaDownloadUrlResponse,
  type MediaUploadUrlResponse,
  type SendGroupMessageResponse,
  type SendMessageResponse
} from "@narayan-chat/shared";

process.env.NODE_ENV = "test";
process.env.PORT = "5004";
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://narayan:change_me_in_prod@127.0.0.1:27017/narayan_chat_media_test?authSource=admin";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.SOCKET_REDIS_ENABLED = "false";
process.env.MINIO_ENDPOINT = process.env.TEST_MINIO_ENDPOINT ?? "127.0.0.1";
process.env.MINIO_PORT = process.env.TEST_MINIO_PORT ?? "9000";
process.env.MINIO_USE_SSL = "false";
process.env.MINIO_ROOT_USER = process.env.TEST_MINIO_USER ?? "narayan_minio";
process.env.MINIO_ROOT_PASSWORD = process.env.TEST_MINIO_PASSWORD ?? "change_me_in_prod_minio";
process.env.MINIO_BUCKET = "narayan-media-integration-test";
// Short 2-second expiry so we can verify actual MinIO presigned URL expiration!
process.env.MINIO_PRESIGN_EXPIRY_SECONDS = "2";

const { createApp } = await import("../../src/app.js");
const { connectDatabase, disconnectDatabase } = await import("../../src/config/database.js");
const { closeSocketServer, initSocketServer } = await import("../../src/sockets/index.js");
const { AttachmentModel } = await import("../../src/modules/media/attachment.model.js");
const { resetMinioClientForTests } = await import("../../src/modules/media/minio.service.js");

let httpServer: HttpServer;
let apiUrl = "";

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  token?: string
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined)
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${apiUrl}${path}`, { ...init, headers });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

async function registerUser(username: string, deviceId: string, deviceName: string) {
  const res = await apiRequest<AuthSessionResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify({
      username,
      displayName: username,
      password: "StrongTestPassword123!",
      device: { deviceId, deviceName }
    })
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

function makeBytes(header: number[], totalSize: number): Uint8Array {
  const out = new Uint8Array(totalSize);
  out.set(header, 0);
  for (let i = header.length; i < totalSize; i++) out[i] = (i * 19 + 7) & 0xff;
  return out;
}

describe("Phase 08 integration: encrypted media & voice over live MinIO, Signal 1:1, and MLS Groups", () => {
  before(async () => {
    resetMinioClientForTests();
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

    const app = createApp();
    httpServer = createServer(app);
    await initSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
    const address = httpServer.address() as AddressInfo;
    apiUrl = `http://127.0.0.1:${address.port}/api/v1`;
  });

  after(async () => {
    await closeSocketServer();
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("handles private image, voice note, MLS group PDF, tamper/auth/expiry rejections, upload resume, and deletion", async () => {
    const aliceAuth = await registerUser("media_alice", "alice_web", "Alice Web");
    const bobAuth = await registerUser("media_bob", "bob_android", "Bob Android");
    const eveAuth = await registerUser("media_eve", "eve_android", "Eve Android");

    // Setup Signal 1:1 keys for Alice <-> Bob
    const aliceSig = await NarayanE2EEClient.create({ userId: aliceAuth.user.id, deviceId: aliceAuth.device.deviceId, signalDeviceId: 1, platform: "web" });
    const bobSig = await NarayanE2EEClient.create({ userId: bobAuth.user.id, deviceId: bobAuth.device.deviceId, signalDeviceId: 1, platform: "android" });
    await apiRequest("/keys/register", { method: "POST", body: JSON.stringify(await aliceSig.buildRegistrationPayload({ ecOneTimePreKeyCount: 2, kemOneTimePreKeyCount: 2 })) }, aliceAuth.tokens.accessToken);
    await apiRequest("/keys/register", { method: "POST", body: JSON.stringify(await bobSig.buildRegistrationPayload({ ecOneTimePreKeyCount: 2, kemOneTimePreKeyCount: 2 })) }, bobAuth.tokens.accessToken);

    const claim = await apiRequest<{ bundles: ClaimedPreKeyBundleDTO[] }>(
      "/keys/prekeys/claim",
      { method: "POST", body: JSON.stringify({ userId: bobAuth.user.id, deviceId: bobAuth.device.deviceId }) },
      aliceAuth.tokens.accessToken
    );
    await aliceSig.establishSession(claim.body.bundles[0]!);

    const convRes = await apiRequest<{ conversation: ConversationDTO }>(
      "/conversations",
      { method: "POST", body: JSON.stringify({ participantId: bobAuth.user.id }) },
      aliceAuth.tokens.accessToken
    );
    const conversationId = convRes.body.conversation.id;

    // 1. Private image encryption + MinIO presigned upload + Signal 1:1 descriptor delivery
    const pngBytes = makeBytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 6144);
    const encImg = encryptMedia({
      bytes: pngBytes,
      category: "image",
      declaredMimeType: "image/png",
      fileName: "secret-photo.png",
      chunkSize: 2048
    });

    const uploadReq1 = await apiRequest<MediaUploadUrlResponse>(
      "/media/upload-url",
      {
        method: "POST",
        body: JSON.stringify({
          scope: "private",
          conversationId,
          category: "image",
          clientUploadId: "img-upload-001",
          encryptedSize: encImg.ciphertextSize,
          ciphertextSha256: encImg.ciphertextSha256
        })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(uploadReq1.status, 201);
    assert.equal(uploadReq1.body.resumed, false);
    assert.equal(uploadReq1.body.uploadUrl.includes(encImg.key), false);

    // Resuming same clientUploadId returns 200 idempotently
    const uploadResume = await apiRequest<MediaUploadUrlResponse>(
      "/media/upload-url",
      {
        method: "POST",
        body: JSON.stringify({
          scope: "private",
          conversationId,
          category: "image",
          clientUploadId: "img-upload-001",
          encryptedSize: encImg.ciphertextSize,
          ciphertextSha256: encImg.ciphertextSha256
        })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(uploadResume.status, 200);
    assert.equal(uploadResume.body.resumed, true);
    assert.equal(uploadResume.body.attachment.id, uploadReq1.body.attachment.id);

    // Upload encrypted blob directly to MinIO presigned URL
    const putRes = await fetch(uploadResume.body.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: encImg.ciphertext
    });
    assert.equal(putRes.ok, true);

    const completeImg = await apiRequest<{ attachment: AttachmentRecordDTO }>(
      "/media/complete",
      { method: "POST", body: JSON.stringify({ attachmentId: uploadReq1.body.attachment.id }) },
      aliceAuth.tokens.accessToken
    );
    assert.equal(completeImg.status, 200);
    assert.equal(completeImg.body.attachment.status, "ready");

    // Idempotent duplicate complete
    const completeImgDup = await apiRequest<{ attachment: AttachmentRecordDTO }>(
      "/media/complete",
      { method: "POST", body: JSON.stringify({ attachmentId: uploadReq1.body.attachment.id }) },
      aliceAuth.tokens.accessToken
    );
    assert.equal(completeImgDup.status, 200);

    // Verify MongoDB attachment doc stores NO decryption key, nonce, filename, or real MIME
    const dbAttachment = await AttachmentModel.findById(uploadReq1.body.attachment.id).lean();
    assert.ok(dbAttachment);
    assert.equal(dbAttachment.mimeType, "application/octet-stream");
    assert.equal("key" in dbAttachment, false);
    assert.equal("noncePrefix" in dbAttachment, false);
    assert.equal("fileName" in dbAttachment, false);
    assert.equal(JSON.stringify(dbAttachment).includes("secret-photo"), false);

    // Alice sends media descriptor inside real Signal 1:1 E2EE message
    const imgDesc = buildMediaDescriptor({
      attachmentId: uploadReq1.body.attachment.id,
      scope: "private",
      targetId: conversationId,
      encrypted: encImg
    });
    const sigEnv = await aliceSig.encryptText(
      bobAuth.user.id,
      1,
      serializeMediaDescriptorForE2EE(imgDesc)
    );
    const sendMediaMsg = await apiRequest<SendMessageResponse>(
      "/messages",
      {
        method: "POST",
        body: JSON.stringify({
          conversationId,
          clientMessageId: "media-msg-001",
          type: "image",
          ciphertext: sigEnv.ciphertext,
          protocolVersion: sigEnv.protocolVersion
        })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(sendMediaMsg.status, 201);

    // Bob decrypts descriptor from E2EE message, downloads ciphertext, decrypts PNG
    const bobPlainDesc = await bobSig.decryptText(aliceAuth.user.id, 1, {
      protocolVersion: sendMediaMsg.body.message.protocolVersion,
      ciphertext: sendMediaMsg.body.message.ciphertext
    });
    const bobDesc = parseMediaDescriptorFromE2EE(bobPlainDesc)!;
    assert.equal(bobDesc.fileName, "secret-photo.png");

    const dlUrlRes = await apiRequest<MediaDownloadUrlResponse>(
      `/media/${bobDesc.attachmentId}/download-url`,
      { method: "GET" },
      bobAuth.tokens.accessToken
    );
    assert.equal(dlUrlRes.status, 200);
    assert.equal(dlUrlRes.body.downloadUrl.includes(bobDesc.key), false);

    const downloadedBytes = new Uint8Array(await (await fetch(dlUrlRes.body.downloadUrl)).arrayBuffer());
    assert.deepEqual(decryptMedia(downloadedBytes, bobDesc), pngBytes);

    // 2. Unauthorized user (Eve) blocked from metadata & download URL
    assert.equal(
      (await apiRequest(`/media/${bobDesc.attachmentId}`, { method: "GET" }, eveAuth.tokens.accessToken)).status,
      403
    );
    assert.equal(
      (await apiRequest(`/media/${bobDesc.attachmentId}/download-url`, { method: "GET" }, eveAuth.tokens.accessToken)).status,
      403
    );

    // 3. Expired presigned URL rejected by MinIO (expiry is 2s in this test)
    await new Promise((resolve) => setTimeout(resolve, 2600));
    const expiredRes = await fetch(dlUrlRes.body.downloadUrl);
    assert.equal(expiredRes.status, 403);

    // 4. Tampered upload rejected on /complete & deleted from MinIO
    const badReq = await apiRequest<MediaUploadUrlResponse>(
      "/media/upload-url",
      {
        method: "POST",
        body: JSON.stringify({
          scope: "private",
          conversationId,
          category: "image",
          clientUploadId: "img-tampered-1",
          encryptedSize: encImg.ciphertextSize,
          ciphertextSha256: encImg.ciphertextSha256
        })
      },
      aliceAuth.tokens.accessToken
    );
    const tamperedBytes = new Uint8Array(encImg.ciphertext);
    tamperedBytes[0] = tamperedBytes[0]! ^ 0xff;
    await fetch(badReq.body.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: tamperedBytes
    });
    const badComplete = await apiRequest(
      "/media/complete",
      { method: "POST", body: JSON.stringify({ attachmentId: badReq.body.attachment.id }) },
      aliceAuth.tokens.accessToken
    );
    assert.equal(badComplete.status, 400);

    // 5. Encrypted voice message via /voice/upload-url & /voice/complete
    const voiceBytes = makeBytes([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02], 4096);
    const encVoice = encryptVoiceMessage({
      audioBytes: voiceBytes,
      declaredMimeType: "audio/ogg",
      durationMs: 3200,
      waveform: [0.2, 0.8, 0.4],
      chunkSize: 2048
    });
    const voiceUpload = await apiRequest<MediaUploadUrlResponse>(
      "/voice/upload-url",
      {
        method: "POST",
        body: JSON.stringify({
          scope: "private",
          conversationId,
          clientUploadId: "voice-upload-001",
          encryptedSize: encVoice.ciphertextSize,
          ciphertextSha256: encVoice.ciphertextSha256
        })
      },
      bobAuth.tokens.accessToken
    );
    assert.equal(voiceUpload.status, 201);
    assert.equal(
      (await fetch(voiceUpload.body.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: encVoice.ciphertext
      })).ok,
      true
    );
    const voiceComplete = await apiRequest<{ attachment: AttachmentRecordDTO }>(
      "/voice/complete",
      { method: "POST", body: JSON.stringify({ attachmentId: voiceUpload.body.attachment.id }) },
      bobAuth.tokens.accessToken
    );
    assert.equal(voiceComplete.status, 200);
    const voiceDesc = buildMediaDescriptor({
      attachmentId: voiceUpload.body.attachment.id,
      scope: "private",
      targetId: conversationId,
      encrypted: encVoice
    });
    const voiceDl = await apiRequest<MediaDownloadUrlResponse>(
      `/media/${voiceUpload.body.attachment.id}/download-url`,
      { method: "GET" },
      aliceAuth.tokens.accessToken
    );
    const voiceDlBytes = new Uint8Array(await (await fetch(voiceDl.body.downloadUrl)).arrayBuffer());
    const decVoice = decryptVoiceMessage(voiceDlBytes, voiceDesc);
    assert.deepEqual(decVoice.audioBytes, voiceBytes);
    assert.equal(decVoice.durationMs, 3200);

    // 6. MLS Group encrypted PDF sharing
    const aliceMls = await NarayanMlsClient.create({ userId: aliceAuth.user.id, deviceId: aliceAuth.device.deviceId, platform: "web" });
    const bobMls = await NarayanMlsClient.create({ userId: bobAuth.user.id, deviceId: bobAuth.device.deviceId, platform: "android" });
    await apiRequest("/groups/key-packages", { method: "POST", body: JSON.stringify({ keyPackages: await bobMls.generateKeyPackages(1) }) }, bobAuth.tokens.accessToken);
    const mlsGroupId = "narayan-media-group-1";
    const genesis = await aliceMls.createGroup(mlsGroupId);
    const grpRes = await apiRequest<{ group: GroupDTO }>(
      "/groups",
      { method: "POST", body: JSON.stringify({ name: "Docs Team", mlsGroupId, ciphersuite: genesis.ciphersuite, initialRatchetTree: genesis.ratchetTree }) },
      aliceAuth.tokens.accessToken
    );
    const groupId = grpRes.body.group.id;
    const kpClaim = await apiRequest<{ keyPackages: ClaimedMlsKeyPackageDTO[] }>(
      "/groups/key-packages/claim",
      { method: "POST", body: JSON.stringify({ userId: bobAuth.user.id, deviceId: bobAuth.device.deviceId }) },
      aliceAuth.tokens.accessToken
    );
    const addBob = await aliceMls.commitAddMember(mlsGroupId, kpClaim.body.keyPackages[0]!.keyPackage, bobAuth.user.id, bobAuth.device.deviceId);
    await apiRequest(
      `/groups/${groupId}/commits`,
      {
        method: "POST",
        body: JSON.stringify({
          expectedEpoch: addBob.expectedEpoch,
          action: "add",
          commitMessage: addBob.commitMessage,
          ratchetTree: addBob.ratchetTree,
          targetUserId: bobAuth.user.id,
          targetDeviceId: bobAuth.device.deviceId,
          targetLeafIndex: addBob.targetLeafIndex,
          welcomeTargets: [{ userId: bobAuth.user.id, deviceId: bobAuth.device.deviceId, leafIndex: addBob.targetLeafIndex!, welcomeMessage: addBob.welcomeMessage! }]
        })
      },
      aliceAuth.tokens.accessToken
    );
    await bobMls.joinFromWelcome({ mlsGroupId, welcomeMessage: addBob.welcomeMessage! });

    const pdfBytes = makeBytes([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37], 7500);
    const encPdf = encryptMedia({ bytes: pdfBytes, category: "document", declaredMimeType: "application/pdf", fileName: "blueprint.pdf", chunkSize: 2048 });
    const pdfUpload = await apiRequest<MediaUploadUrlResponse>(
      "/media/upload-url",
      {
        method: "POST",
        body: JSON.stringify({
          scope: "group",
          groupId,
          category: "document",
          clientUploadId: "grp-pdf-001",
          encryptedSize: encPdf.ciphertextSize,
          ciphertextSha256: encPdf.ciphertextSha256
        })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(pdfUpload.status, 201);
    await fetch(pdfUpload.body.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: encPdf.ciphertext
    });
    assert.equal(
      (await apiRequest("/media/complete", { method: "POST", body: JSON.stringify({ attachmentId: pdfUpload.body.attachment.id }) }, aliceAuth.tokens.accessToken)).status,
      200
    );

    const pdfDesc = buildMediaDescriptor({
      attachmentId: pdfUpload.body.attachment.id,
      scope: "group",
      targetId: groupId,
      encrypted: encPdf
    });
    const mlsPdfEnv = await aliceMls.encryptApplicationMessage(
      mlsGroupId,
      serializeMediaDescriptorForE2EE(pdfDesc)
    );
    const grpMsgRes = await apiRequest<SendGroupMessageResponse>(
      `/groups/${groupId}/messages`,
      {
        method: "POST",
        body: JSON.stringify({
          clientMessageId: "grp-pdf-msg-001",
          epoch: mlsPdfEnv.epoch,
          type: "file",
          ciphertext: mlsPdfEnv.ciphertext
        })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(grpMsgRes.status, 201);

    const bobPdfDesc = parseMediaDescriptorFromE2EE(
      await bobMls.decryptApplicationMessage(mlsGroupId, grpMsgRes.body.message.ciphertext)
    )!;
    const bobPdfDl = await apiRequest<MediaDownloadUrlResponse>(
      `/media/${bobPdfDesc.attachmentId}/download-url`,
      { method: "GET" },
      bobAuth.tokens.accessToken
    );
    const bobPdfBytes = new Uint8Array(await (await fetch(bobPdfDl.body.downloadUrl)).arrayBuffer());
    assert.deepEqual(decryptMedia(bobPdfBytes, bobPdfDesc), pdfBytes);

    // Eve blocked from MLS group attachment
    assert.equal(
      (await apiRequest(`/media/${bobPdfDesc.attachmentId}/download-url`, { method: "GET" }, eveAuth.tokens.accessToken)).status,
      403
    );

    // 7. Secure object deletion
    assert.equal(
      (await apiRequest(`/media/${pdfUpload.body.attachment.id}`, { method: "DELETE" }, aliceAuth.tokens.accessToken)).status,
      204
    );
    assert.equal(
      (await apiRequest(`/media/${pdfUpload.body.attachment.id}/download-url`, { method: "GET" }, bobAuth.tokens.accessToken)).status,
      404
    );
  });
});
