import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import {
  InMemorySignalProtocolStore,
  NarayanE2EEClient,
  NarayanMlsClient,
  createInMemoryRawBackingStore,
  createWrappedKeyVault,
  getVaultJson,
  setVaultJson,
  type MlsStateSnapshot
} from "@narayan-chat/crypto";
import {
  MLS_CIPHERSUITE_NAME,
  type AuthSessionResponse,
  type ClaimedMlsKeyPackageDTO,
  type ClaimedPreKeyBundleDTO,
  type ConversationDTO,
  type EncryptedMessageDTO,
  type GroupDTO,
  type GroupMessageDTO,
  type GroupWelcomeDTO
} from "@narayan-chat/shared";

process.env.NODE_ENV = "test";
process.env.PORT = "5008";
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://narayan:change_me_in_prod@127.0.0.1:27017/narayan_chat_p11d_test?authSource=admin";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.SOCKET_REDIS_ENABLED = "false";

const { createApp } = await import("../../src/app.js");
const { connectDatabase, disconnectDatabase } = await import("../../src/config/database.js");
const { closeSocketServer, initSocketServer } = await import("../../src/sockets/index.js");
const { MessageModel } = await import("../../src/modules/messages/message.model.js");
const { GroupMessageModel } = await import("../../src/modules/groups/group.models.js");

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

describe("Phase 11D — Cross-Platform Persistent E2EE Acceptance (Web ↔ Android)", () => {
  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    const app = createApp();
    httpServer = createServer(app);
    initSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const addr = httpServer.address() as AddressInfo;
    apiUrl = `http://127.0.0.1:${addr.port}/api/v1`;
  });

  after(async () => {
    await closeSocketServer();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("completes Web ↔ Android Signal 1:1 & MLS group messaging across full restarts with tamper/replay/removal rejection", async () => {
    const suffix = crypto.randomBytes(4).toString("hex");
    const webUser = await registerUser(`web_${suffix}`, "web_dev_1", "Web Browser");
    const androidUser = await registerUser(`and_${suffix}`, "android_dev_1", "Android Phone");
    const malloryUser = await registerUser(`mal_${suffix}`, "web_mal_1", "Mallory Device");

    // Simulated persistent platform stores surviving full client teardown/restart
    const webSignalStore = new InMemorySignalProtocolStore();
    const androidSignalStore = new InMemorySignalProtocolStore();
    const mallorySignalStore = new InMemorySignalProtocolStore();

    const webMlsVault = createWrappedKeyVault({
      namespace: "web-mls-vault",
      initialKek: crypto.randomBytes(32),
      backing: createInMemoryRawBackingStore()
    });
    const androidMlsVault = createWrappedKeyVault({
      namespace: "android-mls-vault",
      initialKek: crypto.randomBytes(32),
      backing: createInMemoryRawBackingStore()
    });

    // --- Boot 1: Register Signal keys + MLS KeyPackages (Android uses nobleCryptoProvider) ---
    let webSignal = await NarayanE2EEClient.create({
      userId: webUser.user.id,
      deviceId: webUser.device.deviceId,
      signalDeviceId: 1,
      platform: "web",
      storage: webSignalStore
    });
    let androidSignal = await NarayanE2EEClient.create({
      userId: androidUser.user.id,
      deviceId: androidUser.device.deviceId,
      signalDeviceId: 1,
      platform: "android",
      storage: androidSignalStore
    });
    const mallorySignal = await NarayanE2EEClient.create({
      userId: malloryUser.user.id,
      deviceId: malloryUser.device.deviceId,
      signalDeviceId: 1,
      platform: "web",
      storage: mallorySignalStore
    });

    for (const [client, token] of [
      [webSignal, webUser.tokens.accessToken],
      [androidSignal, androidUser.tokens.accessToken],
      [mallorySignal, malloryUser.tokens.accessToken]
    ] as const) {
      const reg = await client.buildRegistrationPayload({
        ecOneTimePreKeyCount: 3,
        kemOneTimePreKeyCount: 3
      });
      const r = await apiRequest("/keys/register", { method: "POST", body: JSON.stringify(reg) }, token);
      assert.equal(r.status, 201, JSON.stringify(r.body));
    }

    // Android creates MLS KeyPackages under Hermes-compatible nobleCryptoProvider and persists
    let androidMls = await NarayanMlsClient.create({
      userId: androidUser.user.id,
      deviceId: androidUser.device.deviceId,
      platform: "android",
      cryptoProvider: "noble"
    });
    assert.equal(androidMls.providerKind, "noble");
    const androidKps = await androidMls.generateKeyPackages(2);
    await setVaultJson(androidMlsVault, "mls", androidMls.exportSnapshot());
    const kpUpload = await apiRequest(
      "/groups/key-packages",
      {
        method: "POST",
        body: JSON.stringify({ ciphersuite: MLS_CIPHERSUITE_NAME, keyPackages: androidKps })
      },
      androidUser.tokens.accessToken
    );
    assert.equal(kpUpload.status, 201);

    // Web starts 1:1 conversation & sends encrypted message → Android decrypts
    const convRes = await apiRequest<{ conversation: ConversationDTO }>(
      "/conversations",
      { method: "POST", body: JSON.stringify({ participantId: androidUser.user.id }) },
      webUser.tokens.accessToken
    );
    assert.ok(convRes.status === 200 || convRes.status === 201);
    const convId = convRes.body.conversation.id;

    const claim = await apiRequest<{ bundles: ClaimedPreKeyBundleDTO[] }>(
      "/keys/prekeys/claim",
      { method: "POST", body: JSON.stringify({ userId: androidUser.user.id }) },
      webUser.tokens.accessToken
    );
    assert.equal(claim.status, 200);
    await webSignal.establishSession(claim.body.bundles[0]!);

    const secret1 = "Web-to-Android-Before-Restart-SECRET";
    const enc1 = await webSignal.encryptText(androidUser.user.id, 1, secret1);
    const send1 = await apiRequest<{ message: EncryptedMessageDTO }>(
      "/messages",
      {
        method: "POST",
        body: JSON.stringify({
          conversationId: convId,
          clientMessageId: "cmsg_p11d_1",
          type: "text",
          ciphertext: enc1.ciphertext,
          protocolVersion: enc1.protocolVersion
        })
      },
      webUser.tokens.accessToken
    );
    assert.equal(send1.status, 201);

    // Verify server MongoDB holds NO plaintext
    const storedMsg = await MessageModel.findById(send1.body.message.id).lean();
    assert.ok(storedMsg);
    assert.equal(JSON.stringify(storedMsg).includes(secret1), false);

    // Android decrypts message 1
    const dec1 = await androidSignal.decryptText(webUser.user.id, 1, send1.body.message);
    assert.equal(dec1, secret1);

    // Duplicate clientMessageId is idempotent (does not duplicate row)
    const dupRes = await apiRequest<{ message: EncryptedMessageDTO; duplicate?: boolean }>(
      "/messages",
      {
        method: "POST",
        body: JSON.stringify({
          conversationId: convId,
          clientMessageId: "cmsg_p11d_1",
          type: "text",
          ciphertext: enc1.ciphertext,
          protocolVersion: enc1.protocolVersion
        })
      },
      webUser.tokens.accessToken
    );
    assert.ok(dupRes.status === 200 || dupRes.status === 201);
    assert.equal(dupRes.body.message.id, send1.body.message.id);

    // Wrong recipient (Mallory) cannot decrypt Web→Android ciphertext
    await assert.rejects(() => mallorySignal.decryptText(webUser.user.id, 1, send1.body.message));

    // Corrupted ciphertext fails closed
    const tamperedBytes = Buffer.from(enc1.ciphertext, "base64");
    tamperedBytes[tamperedBytes.length - 1] ^= 0xff;
    await assert.rejects(() =>
      androidSignal.decryptText(webUser.user.id, 1, {
        protocolVersion: enc1.protocolVersion,
        ciphertext: tamperedBytes.toString("base64")
      })
    );

    // Replay of already-decrypted Double Ratchet ciphertext is rejected
    await assert.rejects(() => androidSignal.decryptText(webUser.user.id, 1, send1.body.message));

    // --- SIMULATE FULL RESTART OF BOTH WEB AND ANDROID CLIENTS ---
    webSignal = await NarayanE2EEClient.create({
      userId: webUser.user.id,
      deviceId: webUser.device.deviceId,
      signalDeviceId: 1,
      platform: "web",
      storage: webSignalStore
    });
    androidSignal = await NarayanE2EEClient.create({
      userId: androidUser.user.id,
      deviceId: androidUser.device.deviceId,
      signalDeviceId: 1,
      platform: "android",
      storage: androidSignalStore
    });

    assert.equal(await webSignal.hasSession(androidUser.user.id, 1), true);
    assert.equal(await androidSignal.hasSession(webUser.user.id, 1), true);

    // Android → Web reply after BOTH clients restarted
    const secret2 = "Android-to-Web-After-Restart-SECRET";
    const enc2 = await androidSignal.encryptText(webUser.user.id, 1, secret2);
    const send2 = await apiRequest<{ message: EncryptedMessageDTO }>(
      "/messages",
      {
        method: "POST",
        body: JSON.stringify({
          conversationId: convId,
          clientMessageId: "cmsg_p11d_2",
          type: "text",
          ciphertext: enc2.ciphertext,
          protocolVersion: enc2.protocolVersion
        })
      },
      androidUser.tokens.accessToken
    );
    assert.equal(send2.status, 201);
    assert.equal(await webSignal.decryptText(androidUser.user.id, 1, send2.body.message), secret2);

    // --- MLS GROUP: Web adds Android → Android restarts → joins Welcome → decrypts → removed ---
    let webMls = await NarayanMlsClient.create({
      userId: webUser.user.id,
      deviceId: webUser.device.deviceId,
      platform: "web"
    });
    const mlsGroupId = `grp_p11d_${suffix}`;
    const genesis = await webMls.createGroup(mlsGroupId);
    const createGroupRes = await apiRequest<{ group: GroupDTO }>(
      "/groups",
      {
        method: "POST",
        body: JSON.stringify({
          name: "Phase 11D Cross-Platform",
          mlsGroupId: genesis.mlsGroupId,
          ciphersuite: genesis.ciphersuite,
          initialRatchetTree: genesis.ratchetTree
        })
      },
      webUser.tokens.accessToken
    );
    assert.equal(createGroupRes.status, 201);
    const groupId = createGroupRes.body.group.id;

    const kpClaim = await apiRequest<{ keyPackages: ClaimedMlsKeyPackageDTO[] }>(
      "/groups/key-packages/claim",
      { method: "POST", body: JSON.stringify({ userId: androidUser.user.id }) },
      webUser.tokens.accessToken
    );
    assert.equal(kpClaim.status, 200);
    const targetKp = kpClaim.body.keyPackages[0]!;

    const addCommit = await webMls.commitAddMember(
      mlsGroupId,
      targetKp.keyPackage,
      targetKp.userId,
      targetKp.deviceId
    );
    const commitAddRes = await apiRequest(
      `/groups/${groupId}/commits`,
      {
        method: "POST",
        body: JSON.stringify({
          expectedEpoch: addCommit.expectedEpoch,
          action: "add",
          commitMessage: addCommit.commitMessage,
          ratchetTree: addCommit.ratchetTree,
          targetUserId: targetKp.userId,
          targetDeviceId: targetKp.deviceId,
          targetLeafIndex: addCommit.targetLeafIndex,
          newMemberRole: "member",
          welcomeTargets: [
            {
              userId: targetKp.userId,
              deviceId: targetKp.deviceId,
              leafIndex: addCommit.targetLeafIndex ?? 1,
              welcomeMessage: addCommit.welcomeMessage!
            }
          ]
        })
      },
      webUser.tokens.accessToken
    );
    assert.equal(commitAddRes.status, 201, JSON.stringify(commitAddRes.body));
    addCommit.accept();
    await setVaultJson(webMlsVault, "mls", webMls.exportSnapshot());

    // Restart BOTH MLS clients from encrypted vault snapshots
    webMls = await NarayanMlsClient.create({
      userId: webUser.user.id,
      deviceId: webUser.device.deviceId,
      platform: "web"
    });
    webMls.importSnapshot((await getVaultJson<MlsStateSnapshot>(webMlsVault, "mls"))!);

    androidMls = await NarayanMlsClient.create({
      userId: androidUser.user.id,
      deviceId: androidUser.device.deviceId,
      platform: "android",
      cryptoProvider: "noble"
    });
    androidMls.importSnapshot((await getVaultJson<MlsStateSnapshot>(androidMlsVault, "mls"))!);

    const welcomes = await apiRequest<{ welcomes: GroupWelcomeDTO[] }>(
      "/groups/welcomes",
      { method: "GET" },
      androidUser.tokens.accessToken
    );
    assert.equal(welcomes.status, 200);
    const targetWelcome = welcomes.body.welcomes.find((w) => w.mlsGroupId === mlsGroupId);
    assert.ok(targetWelcome);

    await androidMls.joinFromWelcome({
      mlsGroupId: targetWelcome.mlsGroupId,
      welcomeMessage: targetWelcome.welcomeMessage,
      ratchetTree: targetWelcome.ratchetTree
    });
    await setVaultJson(androidMlsVault, "mls", androidMls.exportSnapshot());

    const groupSecret = "MLS-Group-Web-to-Android-After-Restart";
    const gEnc = await webMls.encryptApplicationMessage(mlsGroupId, groupSecret);
    const gSend = await apiRequest<{ message: GroupMessageDTO }>(
      `/groups/${groupId}/messages`,
      {
        method: "POST",
        body: JSON.stringify({
          clientMessageId: "gmsg_p11d_1",
          type: "text",
          epoch: gEnc.epoch,
          ciphertext: gEnc.ciphertext
        })
      },
      webUser.tokens.accessToken
    );
    assert.equal(gSend.status, 201);

    const storedGroupMsg = await GroupMessageModel.findById(gSend.body.message.id).lean();
    assert.equal(JSON.stringify(storedGroupMsg).includes(groupSecret), false);

    assert.equal(
      await androidMls.decryptApplicationMessage(mlsGroupId, gSend.body.message.ciphertext),
      groupSecret
    );

    // Web removes Android via TreeKEM Commit → Android CANNOT decrypt future epoch messages
    const removeCommit = await webMls.commitRemoveMember(mlsGroupId, addCommit.targetLeafIndex ?? 1);
    const commitRmRes = await apiRequest(
      `/groups/${groupId}/commits`,
      {
        method: "POST",
        body: JSON.stringify({
          expectedEpoch: removeCommit.expectedEpoch,
          action: "remove",
          commitMessage: removeCommit.commitMessage,
          ratchetTree: removeCommit.ratchetTree,
          targetUserId: androidUser.user.id,
          targetDeviceId: androidUser.device.deviceId,
          targetLeafIndex: addCommit.targetLeafIndex ?? 1
        })
      },
      webUser.tokens.accessToken
    );
    assert.equal(commitRmRes.status, 201, JSON.stringify(commitRmRes.body));
    removeCommit.accept();

    const postRemovalSecret = "Post-Removal-Confidential-Secret";
    const gEncAfter = await webMls.encryptApplicationMessage(mlsGroupId, postRemovalSecret);
    const gSendAfter = await apiRequest<{ message: GroupMessageDTO }>(
      `/groups/${groupId}/messages`,
      {
        method: "POST",
        body: JSON.stringify({
          clientMessageId: "gmsg_p11d_after_remove",
          type: "text",
          epoch: gEncAfter.epoch,
          ciphertext: gEncAfter.ciphertext
        })
      },
      webUser.tokens.accessToken
    );
    assert.equal(gSendAfter.status, 201);

    // Android MUST fail to decrypt the post-removal epoch message
    await assert.rejects(() =>
      androidMls.decryptApplicationMessage(mlsGroupId, gSendAfter.body.message.ciphertext)
    );
    // Server enforces epoch-scoped history isolation: removed Android may only list
    // messages from [joinedAtEpoch, removedInEpoch) and MUST NOT receive post-removal messages.
    const postRemovalFetch = await apiRequest<{ messages: GroupMessageDTO[] }>(
      `/groups/${groupId}/messages`,
      { method: "GET" },
      androidUser.tokens.accessToken
    );
    assert.equal(postRemovalFetch.status, 200);
    const returnedIds = postRemovalFetch.body.messages.map((m) => m.id);
    assert.equal(
      returnedIds.includes(gSendAfter.body.message.id),
      false,
      "Removed member must NOT receive post-removal epoch messages"
    );
    assert.equal(
      returnedIds.includes(gSend.body.message.id),
      true,
      "Removed member retains access to pre-removal epoch messages from their membership window"
    );
  });
});
