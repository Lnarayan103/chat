import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NarayanMlsClient,
  inspectMlsWireFormat,
  isValidEncodedRatchetTree
} from "@narayan-chat/crypto";
import { sendGroupMessageSchema, uploadMlsKeyPackagesSchema } from "@narayan-chat/shared";

describe("Phase 07 MLS (RFC 9420) unit & cryptographic property tests", () => {
  it("validates strict MLS schemas and rejects plaintext or private key fields", () => {
    assert.equal(
      sendGroupMessageSchema.safeParse({
        clientMessageId: "grp-msg-0001",
        epoch: 0,
        type: "text",
        ciphertext: "AAAAAAAAAAAAAAAAAAAA",
        text: "forbidden plaintext"
      }).success,
      false
    );

    assert.equal(
      uploadMlsKeyPackagesSchema.safeParse({
        keyPackages: ["AAAAAAAAAAAAAAAAAAAA"],
        privatePackage: "NEVER_UPLOAD"
      }).success,
      false
    );

    assert.equal(inspectMlsWireFormat("not-valid-mls-bytes").valid, false);
    assert.equal(isValidEncodedRatchetTree("not-valid-tree"), false);
  });

  it("enforces RFC 9420 add, remove, post-removal confidentiality, new-member isolation, replay rejection, self-update, and rollback", async () => {
    const groupId = "narayan-mls-prop-test-1";
    const alice = await NarayanMlsClient.create({ userId: "alice", deviceId: "web1", platform: "web" });
    const bob = await NarayanMlsClient.create({ userId: "bob", deviceId: "android1", platform: "android" });
    const charlie = await NarayanMlsClient.create({ userId: "charlie", deviceId: "android1", platform: "android" });
    const dave = await NarayanMlsClient.create({ userId: "dave", deviceId: "web1", platform: "web" });
    const outsider = await NarayanMlsClient.create({ userId: "eve", deviceId: "web1", platform: "web" });

    const [bobKp] = await bob.generateKeyPackages(1);
    const [charlieKp] = await charlie.generateKeyPackages(1);
    const [daveKp] = await dave.generateKeyPackages(1);
    assert.equal(inspectMlsWireFormat(bobKp!).wireformat, "mls_key_package");

    // Epoch 0: Alice creates group
    const genesis = await alice.createGroup(groupId);
    assert.equal(genesis.epoch, 0);
    assert.equal(isValidEncodedRatchetTree(genesis.ratchetTree), true);

    // Epoch 1: Alice adds Bob
    const addBob = await alice.commitAddMember(groupId, bobKp!, "bob", "android1");
    assert.equal(addBob.newEpoch, 1);
    await bob.joinFromWelcome({
      mlsGroupId: groupId,
      welcomeMessage: addBob.welcomeMessage!,
      ratchetTree: addBob.ratchetTree
    });
    assert.equal(bob.getGroupEpoch(groupId), 1);

    // Test rollback closure reverts state cleanly
    const failedUpdate = await alice.commitSelfUpdate(groupId);
    assert.equal(alice.getGroupEpoch(groupId), 2);
    failedUpdate.rollback();
    assert.equal(alice.getGroupEpoch(groupId), 1);

    // Epoch 2: Alice adds Charlie (Bob processes commit)
    const addCharlie = await alice.commitAddMember(groupId, charlieKp!, "charlie", "android1");
    assert.equal(addCharlie.newEpoch, 2);
    assert.equal(await bob.processCommit(groupId, addCharlie.commitMessage), 2);
    await charlie.joinFromWelcome({
      mlsGroupId: groupId,
      welcomeMessage: addCharlie.welcomeMessage!,
      ratchetTree: addCharlie.ratchetTree
    });
    assert.equal(charlie.getGroupEpoch(groupId), 2);

    // Epoch 2 messaging: Alice -> Bob & Charlie
    const msgBeforeRemove = await alice.encryptApplicationMessage(groupId, "Epoch 2 secret");
    assert.equal(msgBeforeRemove.ciphertext.includes("Epoch 2 secret"), false);
    assert.equal(await bob.decryptApplicationMessage(groupId, msgBeforeRemove.ciphertext), "Epoch 2 secret");
    assert.equal(await charlie.decryptApplicationMessage(groupId, msgBeforeRemove.ciphertext), "Epoch 2 secret");

    // Property: Replay fails (generation key consumed)
    await assert.rejects(() => bob.decryptApplicationMessage(groupId, msgBeforeRemove.ciphertext));

    // Property: Non-member cannot decrypt
    await assert.rejects(() => outsider.decryptApplicationMessage(groupId, msgBeforeRemove.ciphertext));

    // Epoch 3: Alice removes Charlie (regression check for GHSA-gwp3-968w-m7gv)
    const charlieLeaf = alice.findLeafIndex(groupId, "charlie", "android1");
    assert.notEqual(charlieLeaf, null);
    const removeCharlie = await alice.commitRemoveMember(groupId, charlieLeaf!);
    assert.equal(removeCharlie.newEpoch, 3);
    assert.equal(await bob.processCommit(groupId, removeCharlie.commitMessage), 3);

    // Post-removal message encrypted in Epoch 3
    const postRemovalMsg = await alice.encryptApplicationMessage(groupId, "After Charlie removed");
    assert.equal(await bob.decryptApplicationMessage(groupId, postRemovalMsg.ciphertext), "After Charlie removed");

    // Property: Removed Charlie CANNOT decrypt post-removal message
    await assert.rejects(() => charlie.decryptApplicationMessage(groupId, postRemovalMsg.ciphertext));

    // Even if Charlie tries to process the Remove commit, Charlie MUST NOT decrypt post-removal messages
    try {
      await charlie.processCommit(groupId, removeCharlie.commitMessage);
    } catch {
      // Expected in strict RFC 9420 clients rejecting own removal
    }
    await assert.rejects(() => charlie.decryptApplicationMessage(groupId, postRemovalMsg.ciphertext));

    // Epoch 4: Post-compromise self-update commit by Bob
    const bobUpdate = await bob.commitSelfUpdate(groupId);
    assert.equal(bobUpdate.newEpoch, 4);
    assert.equal(await alice.processCommit(groupId, bobUpdate.commitMessage), 4);

    // Epoch 5: Alice adds Dave (new member)
    const addDave = await alice.commitAddMember(groupId, daveKp!, "dave", "web1");
    assert.equal(addDave.newEpoch, 5);
    assert.equal(await bob.processCommit(groupId, addDave.commitMessage), 5);
    await dave.joinFromWelcome({
      mlsGroupId: groupId,
      welcomeMessage: addDave.welcomeMessage!,
      ratchetTree: addDave.ratchetTree
    });

    // Property: New member Dave CANNOT decrypt past epoch 2 or epoch 3 messages
    await assert.rejects(() => dave.decryptApplicationMessage(groupId, msgBeforeRemove.ciphertext));
    await assert.rejects(() => dave.decryptApplicationMessage(groupId, postRemovalMsg.ciphertext));

    // Dave CAN decrypt new epoch 5 messages
    const epoch5Msg = await alice.encryptApplicationMessage(groupId, "Welcome Dave!");
    assert.equal(await bob.decryptApplicationMessage(groupId, epoch5Msg.ciphertext), "Welcome Dave!");
    assert.equal(await dave.decryptApplicationMessage(groupId, epoch5Msg.ciphertext), "Welcome Dave!");
  });
});
