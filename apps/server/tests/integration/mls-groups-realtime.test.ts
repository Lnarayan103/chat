import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import { io as createSocketClient, type Socket as ClientSocket } from "socket.io-client";
import { NarayanMlsClient } from "@narayan-chat/crypto";
import {
  SOCKET_EVENTS,
  type AuthSessionResponse,
  type ClaimedMlsKeyPackageDTO,
  type GroupDTO,
  type GroupEpochDTO,
  type GroupEventDTO,
  type GroupMessageDTO,
  type GroupWelcomeDTO,
  type PaginatedGroupMessagesResponse,
  type SendGroupMessageResponse,
  type SocketAck
} from "@narayan-chat/shared";

process.env.NODE_ENV = "test";
process.env.PORT = "5003";
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://narayan:change_me_in_prod@127.0.0.1:27017/narayan_chat_mls_test?authSource=admin";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.SOCKET_REDIS_ENABLED = "false";

const { createApp } = await import("../../src/app.js");
const { connectDatabase, disconnectDatabase } = await import("../../src/config/database.js");
const { closeSocketServer, initSocketServer } = await import("../../src/sockets/index.js");
const {
  GroupDeviceModel,
  GroupEpochModel,
  GroupEventModel,
  GroupKeyPackageModel,
  GroupMemberModel,
  GroupMessageModel,
  GroupModel
} = await import("../../src/modules/groups/group.models.js");

let httpServer: HttpServer;
let baseUrl = "";
let apiUrl = "";
const socketsToClose: ClientSocket[] = [];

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

async function loginDevice(username: string, deviceId: string, deviceName: string) {
  const res = await apiRequest<AuthSessionResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({
      username,
      password: "StrongTestPassword123!",
      device: { deviceId, deviceName }
    })
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

async function connectSocket(token: string): Promise<ClientSocket> {
  const socket = createSocketClient(baseUrl, {
    auth: { token },
    transports: ["websocket"],
    reconnection: false,
    timeout: 5000
  });
  socketsToClose.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
  });
  return socket;
}

function emitWithAck<T>(socket: ClientSocket, event: string, payload: unknown): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (ack: SocketAck<T>) => resolve(ack));
  });
}

function waitForEvent<T>(socket: ClientSocket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for "${event}"`));
    }, timeoutMs);
    const handler = (data: T) => {
      clearTimeout(timer);
      resolve(data);
    };
    socket.once(event, handler);
  });
}

describe("Phase 07 integration: MLS (RFC 9420) encrypted group chat over Socket.IO & MongoDB", () => {
  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

    const app = createApp();
    httpServer = createServer(app);
    await initSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));

    const address = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    apiUrl = `${baseUrl}/api/v1`;
  });

  after(async () => {
    for (const s of socketsToClose) {
      if (s.connected) s.disconnect();
    }
    await closeSocketServer();
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("handles group creation, atomic KeyPackages, epoch CAS, RBAC, post-removal confidentiality, history isolation, multi-device revocation, and offline sync", async () => {
    const aliceAuth = await registerUser("mls_alice", "alice_web", "Alice Web");
    const bobAuth1 = await registerUser("mls_bob", "bob_android", "Bob Android");
    const bobAuth2 = await loginDevice("mls_bob", "bob_web", "Bob Web");
    const charlieAuth = await registerUser("mls_charlie", "charlie_android", "Charlie Android");
    const daveAuth = await registerUser("mls_dave", "dave_web", "Dave Web");

    const aliceMls = await NarayanMlsClient.create({ userId: aliceAuth.user.id, deviceId: aliceAuth.device.deviceId, platform: "web" });
    const bobMls1 = await NarayanMlsClient.create({ userId: bobAuth1.user.id, deviceId: bobAuth1.device.deviceId, platform: "android" });
    const bobMls2 = await NarayanMlsClient.create({ userId: bobAuth2.user.id, deviceId: bobAuth2.device.deviceId, platform: "web" });
    const charlieMls = await NarayanMlsClient.create({ userId: charlieAuth.user.id, deviceId: charlieAuth.device.deviceId, platform: "android" });
    const daveMls = await NarayanMlsClient.create({ userId: daveAuth.user.id, deviceId: daveAuth.device.deviceId, platform: "web" });

    // Reject invalid MLS KeyPackage wire bytes
    const badKpRes = await apiRequest(
      "/groups/key-packages",
      { method: "POST", body: JSON.stringify({ keyPackages: ["AAAAAAAAAAAAAAAAAAAA"] }) },
      bobAuth1.tokens.accessToken
    );
    assert.equal(badKpRes.status, 400);

    // Upload real RFC 9420 KeyPackages for all joining devices
    const uploadKp = async (mls: NarayanMlsClient, token: string, count: number) => {
      const kps = await mls.generateKeyPackages(count);
      const res = await apiRequest<{ available: number }>(
        "/groups/key-packages",
        { method: "POST", body: JSON.stringify({ keyPackages: kps }) },
        token
      );
      assert.equal(res.status, 201);
    };

    await Promise.all([
      uploadKp(bobMls1, bobAuth1.tokens.accessToken, 2),
      uploadKp(bobMls2, bobAuth2.tokens.accessToken, 2),
      uploadKp(charlieMls, charlieAuth.tokens.accessToken, 1),
      uploadKp(daveMls, daveAuth.tokens.accessToken, 1)
    ]);

    // Verify concurrent atomic KeyPackage claiming hands out distinct packages
    const [bobClaim1, bobClaim2] = await Promise.all([
      apiRequest<{ keyPackages: ClaimedMlsKeyPackageDTO[] }>(
        "/groups/key-packages/claim",
        { method: "POST", body: JSON.stringify({ userId: bobAuth1.user.id, deviceId: bobAuth1.device.deviceId }) },
        aliceAuth.tokens.accessToken
      ),
      apiRequest<{ keyPackages: ClaimedMlsKeyPackageDTO[] }>(
        "/groups/key-packages/claim",
        { method: "POST", body: JSON.stringify({ userId: bobAuth1.user.id, deviceId: bobAuth1.device.deviceId }) },
        charlieAuth.tokens.accessToken
      )
    ]);
    assert.equal(bobClaim1.status, 200);
    assert.equal(bobClaim2.status, 200);
    assert.notEqual(bobClaim1.body.keyPackages[0]!.id, bobClaim2.body.keyPackages[0]!.id);

    // Alice creates group (Epoch 0)
    const mlsGroupId = "narayan-group-e2ee-001";
    const genesis = await aliceMls.createGroup(mlsGroupId);
    const createRes = await apiRequest<{ group: GroupDTO }>(
      "/groups",
      {
        method: "POST",
        body: JSON.stringify({
          name: "Core Security Team",
          description: "MLS encrypted group",
          mlsGroupId,
          ciphersuite: genesis.ciphersuite,
          initialRatchetTree: genesis.ratchetTree
        })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(createRes.status, 201);
    const groupId = createRes.body.group.id;

    // Verify all blueprint collections exist with zero private keys
    assert.equal(await GroupModel.countDocuments({ _id: groupId }), 1);
    assert.equal(await GroupMemberModel.countDocuments({ groupId }), 1);
    assert.equal(await GroupDeviceModel.countDocuments({ groupId }), 1);
    assert.equal(await GroupEpochModel.countDocuments({ groupId }), 1);
    assert.equal(await GroupEventModel.countDocuments({ groupId }), 1);
    const storedKp = await GroupKeyPackageModel.findOne({ userId: bobAuth1.user.id }).lean();
    assert.ok(storedKp);
    assert.equal("privatePackage" in storedKp, false);

    // Connect sockets
    const sockAlice = await connectSocket(aliceAuth.tokens.accessToken);
    const sockBob1 = await connectSocket(bobAuth1.tokens.accessToken);
    const sockCharlie = await connectSocket(charlieAuth.tokens.accessToken);

    // Alice adds Bob Android (Epoch 1)
    const bobWelcomeP = waitForEvent<GroupWelcomeDTO>(sockBob1, SOCKET_EVENTS.GROUP_WELCOME_NEW);
    const addBobBundle = await aliceMls.commitAddMember(
      mlsGroupId,
      bobClaim1.body.keyPackages[0]!.keyPackage,
      bobAuth1.user.id,
      bobAuth1.device.deviceId
    );
    const commitBobRes = await apiRequest<{ group: GroupDTO; epoch: GroupEpochDTO }>(
      `/groups/${groupId}/commits`,
      {
        method: "POST",
        body: JSON.stringify({
          expectedEpoch: addBobBundle.expectedEpoch,
          action: "add",
          commitMessage: addBobBundle.commitMessage,
          ratchetTree: addBobBundle.ratchetTree,
          targetUserId: bobAuth1.user.id,
          targetDeviceId: bobAuth1.device.deviceId,
          targetLeafIndex: addBobBundle.targetLeafIndex,
          welcomeTargets: [
            {
              userId: bobAuth1.user.id,
              deviceId: bobAuth1.device.deviceId,
              leafIndex: addBobBundle.targetLeafIndex!,
              welcomeMessage: addBobBundle.welcomeMessage!
            }
          ]
        })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(commitBobRes.status, 201);
    assert.equal(commitBobRes.body.group.currentEpoch, 1);

    const bobWelcome = await bobWelcomeP;
    await bobMls1.joinFromWelcome({
      mlsGroupId,
      welcomeMessage: bobWelcome.welcomeMessage,
      ratchetTree: bobWelcome.ratchetTree
    });

    // Claim Charlie's KeyPackage & Alice adds Charlie (Epoch 2)
    const charlieClaim = await apiRequest<{ keyPackages: ClaimedMlsKeyPackageDTO[] }>(
      "/groups/key-packages/claim",
      { method: "POST", body: JSON.stringify({ userId: charlieAuth.user.id, deviceId: charlieAuth.device.deviceId }) },
      aliceAuth.tokens.accessToken
    );
    const bobCommit2P = waitForEvent<GroupEpochDTO>(sockBob1, SOCKET_EVENTS.GROUP_COMMIT_NEW);
    const charlieWelcomeP = waitForEvent<GroupWelcomeDTO>(sockCharlie, SOCKET_EVENTS.GROUP_WELCOME_NEW);

    const addCharlieBundle = await aliceMls.commitAddMember(
      mlsGroupId,
      charlieClaim.body.keyPackages[0]!.keyPackage,
      charlieAuth.user.id,
      charlieAuth.device.deviceId
    );
    const commitCharlieRes = await apiRequest<{ group: GroupDTO }>(
      `/groups/${groupId}/commits`,
      {
        method: "POST",
        body: JSON.stringify({
          expectedEpoch: addCharlieBundle.expectedEpoch,
          action: "add",
          commitMessage: addCharlieBundle.commitMessage,
          ratchetTree: addCharlieBundle.ratchetTree,
          targetUserId: charlieAuth.user.id,
          targetDeviceId: charlieAuth.device.deviceId,
          targetLeafIndex: addCharlieBundle.targetLeafIndex,
          welcomeTargets: [
            {
              userId: charlieAuth.user.id,
              deviceId: charlieAuth.device.deviceId,
              leafIndex: addCharlieBundle.targetLeafIndex!,
              welcomeMessage: addCharlieBundle.welcomeMessage!
            }
          ]
        })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(commitCharlieRes.status, 201);

    const bobCommit2 = await bobCommit2P;
    const charlieWelcome = await charlieWelcomeP;
    await bobMls1.processCommit(mlsGroupId, bobCommit2.commitMessage!);
    await charlieMls.joinFromWelcome({
      mlsGroupId,
      welcomeMessage: charlieWelcome.welcomeMessage,
      ratchetTree: charlieWelcome.ratchetTree
    });

    // Reject malicious membership change by non-admin (Bob)
    const bobEvilUpdate = await bobMls1.commitSelfUpdate(mlsGroupId);
    const bobEvilRemoveRes = await apiRequest(
      `/groups/${groupId}/commits`,
      {
        method: "POST",
        body: JSON.stringify({
          expectedEpoch: 2,
          action: "remove",
          commitMessage: bobEvilUpdate.commitMessage,
          ratchetTree: bobEvilUpdate.ratchetTree,
          targetUserId: charlieAuth.user.id,
          targetDeviceId: charlieAuth.device.deviceId
        })
      },
      bobAuth1.tokens.accessToken
    );
    assert.equal(bobEvilRemoveRes.status, 403);
    bobEvilUpdate.rollback();

    // Concurrent/stale epoch commit conflict returns 409 EPOCH_CONFLICT
    const staleUpdate = await bobMls1.commitSelfUpdate(mlsGroupId);
    const staleRes = await apiRequest(
      `/groups/${groupId}/commits`,
      {
        method: "POST",
        body: JSON.stringify({
          expectedEpoch: 1, // stale! server is at 2
          action: "update",
          commitMessage: staleUpdate.commitMessage,
          ratchetTree: staleUpdate.ratchetTree
        })
      },
      bobAuth1.tokens.accessToken
    );
    assert.equal(staleRes.status, 409);
    staleUpdate.rollback();

    // Plaintext field rejected on group message send
    const enc1 = await aliceMls.encryptApplicationMessage(mlsGroupId, "TopSecret Group Hello!");
    const ptAttempt = await apiRequest(
      `/groups/${groupId}/messages`,
      {
        method: "POST",
        body: JSON.stringify({
          clientMessageId: "grp-msg-plaintext",
          epoch: enc1.epoch,
          ciphertext: enc1.ciphertext,
          text: "NO PLAINTEXT"
        })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(ptAttempt.status, 400);

    // Real encrypted Socket.IO group message (Epoch 2): Alice -> Bob & Charlie
    const bobMsg1P = waitForEvent<GroupMessageDTO>(sockBob1, SOCKET_EVENTS.GROUP_MESSAGE_NEW);
    const charlieMsg1P = waitForEvent<GroupMessageDTO>(sockCharlie, SOCKET_EVENTS.GROUP_MESSAGE_NEW);
    const sendAck1 = await emitWithAck<SendGroupMessageResponse>(sockAlice, SOCKET_EVENTS.GROUP_MESSAGE_SEND, {
      groupId,
      clientMessageId: "grp-e2ee-msg-001",
      epoch: enc1.epoch,
      type: "text",
      ciphertext: enc1.ciphertext
    });
    assert.equal(sendAck1.ok, true);
    const [bobMsg1, charlieMsg1] = await Promise.all([bobMsg1P, charlieMsg1P]);

    // Verify MongoDB stores ZERO plaintext
    const dbGrpMsg = await GroupMessageModel.findById(bobMsg1.id).lean();
    assert.ok(dbGrpMsg);
    assert.equal(JSON.stringify(dbGrpMsg).includes("TopSecret Group Hello"), false);

    assert.equal(await bobMls1.decryptApplicationMessage(mlsGroupId, bobMsg1.ciphertext), "TopSecret Group Hello!");
    assert.equal(await charlieMls.decryptApplicationMessage(mlsGroupId, charlieMsg1.ciphertext), "TopSecret Group Hello!");

    // Duplicate clientMessageId is idempotent
    const dupAck = await emitWithAck<SendGroupMessageResponse>(sockAlice, SOCKET_EVENTS.GROUP_MESSAGE_SEND, {
      groupId,
      clientMessageId: "grp-e2ee-msg-001",
      epoch: enc1.epoch,
      type: "text",
      ciphertext: enc1.ciphertext
    });
    assert.equal(dupAck.ok, true);
    if (dupAck.ok) assert.equal(dupAck.data.duplicate, true);

    // Alice removes Charlie (Epoch 3) — Charlie does NOT receive Remove commit
    let charlieSawPostRemoval = false;
    sockCharlie.on(SOCKET_EVENTS.GROUP_MESSAGE_NEW, () => {
      charlieSawPostRemoval = true;
    });
    const bobCommit3P = waitForEvent<GroupEpochDTO>(sockBob1, SOCKET_EVENTS.GROUP_COMMIT_NEW);
    const charlieLeaf = aliceMls.findLeafIndex(mlsGroupId, charlieAuth.user.id, charlieAuth.device.deviceId)!;
    const removeCharlieBundle = await aliceMls.commitRemoveMember(mlsGroupId, charlieLeaf);
    const removeRes = await apiRequest<{ group: GroupDTO }>(
      `/groups/${groupId}/commits`,
      {
        method: "POST",
        body: JSON.stringify({
          expectedEpoch: removeCharlieBundle.expectedEpoch,
          action: "remove",
          commitMessage: removeCharlieBundle.commitMessage,
          ratchetTree: removeCharlieBundle.ratchetTree,
          targetUserId: charlieAuth.user.id,
          targetDeviceId: charlieAuth.device.deviceId,
          targetLeafIndex: charlieLeaf
        })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(removeRes.status, 201);
    const bobCommit3 = await bobCommit3P;
    assert.equal(await bobMls1.processCommit(mlsGroupId, bobCommit3.commitMessage!), 3);

    // Post-removal secret message (Epoch 3)
    const encPostRemove = await aliceMls.encryptApplicationMessage(mlsGroupId, "Secret After Removal");
    const bobMsg2P = waitForEvent<GroupMessageDTO>(sockBob1, SOCKET_EVENTS.GROUP_MESSAGE_NEW);
    await emitWithAck<SendGroupMessageResponse>(sockAlice, SOCKET_EVENTS.GROUP_MESSAGE_SEND, {
      groupId,
      clientMessageId: "grp-e2ee-msg-002",
      epoch: encPostRemove.epoch,
      type: "text",
      ciphertext: encPostRemove.ciphertext
    });
    const bobMsg2 = await bobMsg2P;
    assert.equal(await bobMls1.decryptApplicationMessage(mlsGroupId, bobMsg2.ciphertext), "Secret After Removal");
    assert.equal(charlieSawPostRemoval, false);

    // Removed Charlie blocked from future epochs, messages, and sending
    assert.equal(
      (await apiRequest(`/groups/${groupId}/epochs?afterEpoch=2`, { method: "GET" }, charlieAuth.tokens.accessToken)).status,
      403
    );
    const charlieSendAfterRemove = await emitWithAck(sockCharlie, SOCKET_EVENTS.GROUP_MESSAGE_SEND, {
      groupId,
      clientMessageId: "charlie-stale-msg-1",
      epoch: 2,
      ciphertext: enc1.ciphertext
    });
    assert.equal(charlieSendAfterRemove.ok, false);
    if (!charlieSendAfterRemove.ok) assert.equal(charlieSendAfterRemove.error.code, "FORBIDDEN");

    // Cryptographically Charlie cannot decrypt Epoch 3 ciphertext
    await assert.rejects(() => charlieMls.decryptApplicationMessage(mlsGroupId, bobMsg2.ciphertext));

    // Alice adds Dave (Epoch 4) — new member CANNOT read past epoch messages!
    const daveClaim = await apiRequest<{ keyPackages: ClaimedMlsKeyPackageDTO[] }>(
      "/groups/key-packages/claim",
      { method: "POST", body: JSON.stringify({ userId: daveAuth.user.id, deviceId: daveAuth.device.deviceId }) },
      aliceAuth.tokens.accessToken
    );
    const bobCommit4P = waitForEvent<GroupEpochDTO>(sockBob1, SOCKET_EVENTS.GROUP_COMMIT_NEW);
    const addDaveBundle = await aliceMls.commitAddMember(
      mlsGroupId,
      daveClaim.body.keyPackages[0]!.keyPackage,
      daveAuth.user.id,
      daveAuth.device.deviceId
    );
    assert.equal(
      (
        await apiRequest(
          `/groups/${groupId}/commits`,
          {
            method: "POST",
            body: JSON.stringify({
              expectedEpoch: addDaveBundle.expectedEpoch,
              action: "add",
              commitMessage: addDaveBundle.commitMessage,
              ratchetTree: addDaveBundle.ratchetTree,
              targetUserId: daveAuth.user.id,
              targetDeviceId: daveAuth.device.deviceId,
              targetLeafIndex: addDaveBundle.targetLeafIndex,
              welcomeTargets: [
                {
                  userId: daveAuth.user.id,
                  deviceId: daveAuth.device.deviceId,
                  leafIndex: addDaveBundle.targetLeafIndex!,
                  welcomeMessage: addDaveBundle.welcomeMessage!
                }
              ]
            })
          },
          aliceAuth.tokens.accessToken
        )
      ).status,
      201
    );
    const bobCommit4 = await bobCommit4P;
    assert.equal(await bobMls1.processCommit(mlsGroupId, bobCommit4.commitMessage!), 4);

    // Dave fetches Welcome offline & checks message history (must see 0 pre-join messages!)
    const daveWelcomes = await apiRequest<{ welcomes: GroupWelcomeDTO[] }>(
      "/groups/welcomes",
      { method: "GET" },
      daveAuth.tokens.accessToken
    );
    assert.equal(daveWelcomes.body.welcomes.length, 1);
    await daveMls.joinFromWelcome({
      mlsGroupId,
      welcomeMessage: daveWelcomes.body.welcomes[0]!.welcomeMessage,
      ratchetTree: daveWelcomes.body.welcomes[0]!.ratchetTree
    });

    const daveHistory = await apiRequest<PaginatedGroupMessagesResponse>(
      `/groups/${groupId}/messages`,
      { method: "GET" },
      daveAuth.tokens.accessToken
    );
    assert.equal(daveHistory.status, 200);
    assert.equal(daveHistory.body.messages.length, 0);

    // Offline recovery for Bob1: disconnect while Alice sends 2 messages in Epoch 4
    const lastBobSeq = bobMsg2.seq;
    sockBob1.disconnect();

    const offline1 = await aliceMls.encryptApplicationMessage(mlsGroupId, "Offline msg 1");
    const offline2 = await aliceMls.encryptApplicationMessage(mlsGroupId, "Offline msg 2");
    assert.equal(
      (
        await apiRequest(
          `/groups/${groupId}/messages`,
          {
            method: "POST",
            body: JSON.stringify({
              clientMessageId: "grp-offline-001",
              epoch: offline1.epoch,
              type: "text",
              ciphertext: offline1.ciphertext
            })
          },
          aliceAuth.tokens.accessToken
        )
      ).status,
      201
    );
    assert.equal(
      (
        await apiRequest(
          `/groups/${groupId}/messages`,
          {
            method: "POST",
            body: JSON.stringify({
              clientMessageId: "grp-offline-002",
              epoch: offline2.epoch,
              type: "text",
              ciphertext: offline2.ciphertext
            })
          },
          aliceAuth.tokens.accessToken
        )
      ).status,
      201
    );

    const sockBob1Re = await connectSocket(bobAuth1.tokens.accessToken);
    const syncAck = await emitWithAck<{
      epochs: GroupEpochDTO[];
      currentEpoch: number;
      messages: PaginatedGroupMessagesResponse;
    }>(sockBob1Re, SOCKET_EVENTS.GROUP_SYNC, {
      groupId,
      afterEpoch: 4,
      afterSeq: lastBobSeq,
      limit: 20
    });
    assert.equal(syncAck.ok, true);
    if (!syncAck.ok) return;
    assert.equal(syncAck.data.messages.messages.length, 2);
    assert.equal(
      await bobMls1.decryptApplicationMessage(mlsGroupId, syncAck.data.messages.messages[0]!.ciphertext),
      "Offline msg 1"
    );
    assert.equal(
      await bobMls1.decryptApplicationMessage(mlsGroupId, syncAck.data.messages.messages[1]!.ciphertext),
      "Offline msg 2"
    );

    // Multi-device addition & revocation: Alice adds Bob's 2nd device (Epoch 5), then Bob revokes it
    const bob2Claim = await apiRequest<{ keyPackages: ClaimedMlsKeyPackageDTO[] }>(
      "/groups/key-packages/claim",
      { method: "POST", body: JSON.stringify({ userId: bobAuth2.user.id, deviceId: bobAuth2.device.deviceId }) },
      aliceAuth.tokens.accessToken
    );
    const addBob2Bundle = await aliceMls.commitAddMember(
      mlsGroupId,
      bob2Claim.body.keyPackages[0]!.keyPackage,
      bobAuth2.user.id,
      bobAuth2.device.deviceId
    );
    assert.equal(
      (
        await apiRequest(
          `/groups/${groupId}/commits`,
          {
            method: "POST",
            body: JSON.stringify({
              expectedEpoch: addBob2Bundle.expectedEpoch,
              action: "add",
              commitMessage: addBob2Bundle.commitMessage,
              ratchetTree: addBob2Bundle.ratchetTree,
              targetUserId: bobAuth2.user.id,
              targetDeviceId: bobAuth2.device.deviceId,
              targetLeafIndex: addBob2Bundle.targetLeafIndex,
              welcomeTargets: [
                {
                  userId: bobAuth2.user.id,
                  deviceId: bobAuth2.device.deviceId,
                  leafIndex: addBob2Bundle.targetLeafIndex!,
                  welcomeMessage: addBob2Bundle.welcomeMessage!
                }
              ]
            })
          },
          aliceAuth.tokens.accessToken
        )
      ).status,
      201
    );

    const revokedEventP = waitForEvent<GroupEventDTO>(sockAlice, SOCKET_EVENTS.GROUP_EVENT_NEW);
    assert.equal(
      (await apiRequest(`/users/me/devices/${bobAuth2.device.id}`, { method: "DELETE" }, bobAuth1.tokens.accessToken)).status,
      204
    );
    const revokedEvent = await revokedEventP;
    assert.equal(revokedEvent.type, "device_revoked");
    assert.equal(revokedEvent.targetDeviceId, bobAuth2.device.deviceId);

    // Unused KeyPackages for revoked device deleted
    assert.equal(
      await GroupKeyPackageModel.countDocuments({ userId: bobAuth2.user.id, deviceId: bobAuth2.device.deviceId, consumed: false }),
      0
    );
  });
});
