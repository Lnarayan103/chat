import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  IdentityChangedError,
  InvalidKeyBundleError,
  NarayanE2EEClient,
  compareSafetyNumbers,
  verifySignedEcPreKey,
  verifySignedKemPreKey
} from "@narayan-chat/crypto";
import { registerKeysSchema, type ClaimedPreKeyBundleDTO } from "@narayan-chat/shared";

function toClaimedBundle(
  userId: string,
  deviceId: string,
  reg: Awaited<ReturnType<NarayanE2EEClient["buildRegistrationPayload"]>>,
  useOtpIndex = 0
): ClaimedPreKeyBundleDTO {
  return {
    userId,
    deviceId,
    signalDeviceId: reg.signalDeviceId,
    registrationId: reg.registrationId,
    identity: reg.identity,
    ecSignedPreKey: reg.ecSignedPreKey,
    ecOneTimePreKey: reg.ecOneTimePreKeys[useOtpIndex] ?? null,
    kemLastResortPreKey: reg.kemLastResortPreKey,
    kemOneTimePreKey: reg.kemOneTimePreKeys[useOtpIndex] ?? null
  };
}

describe("Phase 06 Signal Protocol E2EE unit & interoperability tests", () => {
  it("generates valid composite identities, signed EC & ML-KEM-1024 prekeys, and rejects tampered signatures", async () => {
    const bob = await NarayanE2EEClient.create({
      userId: "bob",
      deviceId: "bob_android_1",
      signalDeviceId: 1,
      platform: "android"
    });
    const reg = await bob.buildRegistrationPayload({ ecOneTimePreKeyCount: 2, kemOneTimePreKeyCount: 2 });

    assert.equal(await verifySignedEcPreKey(reg.identity, reg.ecSignedPreKey), true);
    assert.equal(await verifySignedKemPreKey(reg.identity, reg.kemLastResortPreKey), true);
    assert.equal(await verifySignedKemPreKey(reg.identity, reg.kemOneTimePreKeys[0]!), true);

    // Tamper signature byte by flipping base64 character
    const badSig = reg.ecSignedPreKey.signature.startsWith("A")
      ? `B${reg.ecSignedPreKey.signature.slice(1)}`
      : `A${reg.ecSignedPreKey.signature.slice(1)}`;
    assert.equal(
      await verifySignedEcPreKey(reg.identity, { ...reg.ecSignedPreKey, signature: badSig }),
      false
    );

    const badKemSig = reg.kemLastResortPreKey.signature.startsWith("A")
      ? `B${reg.kemLastResortPreKey.signature.slice(1)}`
      : `A${reg.kemLastResortPreKey.signature.slice(1)}`;
    assert.equal(
      await verifySignedKemPreKey(reg.identity, { ...reg.kemLastResortPreKey, signature: badKemSig }),
      false
    );

    // Zod schema strictly rejects any private key field
    const withPrivateKey = registerKeysSchema.safeParse({
      ...reg,
      privateKey: "should-never-be-accepted"
    });
    assert.equal(withPrivateKey.success, false);
  });

  it("supports Web-to-Android and Android-to-Web encrypted round trips with matching safety numbers", async () => {
    const aliceWeb = await NarayanE2EEClient.create({
      userId: "alice",
      deviceId: "alice_web_1",
      signalDeviceId: 1,
      platform: "web"
    });
    const bobAndroid = await NarayanE2EEClient.create({
      userId: "bob",
      deviceId: "bob_android_1",
      signalDeviceId: 1,
      platform: "android"
    });
    const eveAndroid = await NarayanE2EEClient.create({
      userId: "eve",
      deviceId: "eve_android_1",
      signalDeviceId: 1,
      platform: "android"
    });

    const aliceReg = await aliceWeb.buildRegistrationPayload({ ecOneTimePreKeyCount: 2, kemOneTimePreKeyCount: 2 });
    const bobReg = await bobAndroid.buildRegistrationPayload({ ecOneTimePreKeyCount: 2, kemOneTimePreKeyCount: 2 });
    await eveAndroid.buildRegistrationPayload({ ecOneTimePreKeyCount: 1, kemOneTimePreKeyCount: 1 });

    // Alice (Web) establishes session with Bob (Android)
    await aliceWeb.establishSession(toClaimedBundle("bob", "bob_android_1", bobReg, 0));
    assert.equal(await aliceWeb.hasSession("bob", 1), true);

    // Safety numbers match identically
    const aliceSn = await aliceWeb.getSafetyNumber("bob", bobReg.identity);
    const bobSn = await bobAndroid.getSafetyNumber("alice", aliceReg.identity);
    assert.equal(compareSafetyNumbers(aliceSn.numeric, bobSn.numeric), true);

    // Web -> Android
    const msg1Plain = "Namaste Bob! Encrypted from Web browser.";
    const env1 = await aliceWeb.encryptText("bob", 1, msg1Plain);
    assert.equal(env1.protocolVersion, 2);
    assert.equal(env1.ciphertext.includes("Namaste"), false);

    const decryptedByBob = await bobAndroid.decryptText("alice", 1, env1);
    assert.equal(decryptedByBob, msg1Plain);

    // Android -> Web reply
    const msg2Plain = "Hello Alice! Decrypted on Android & replying securely.";
    const env2 = await bobAndroid.encryptText("alice", 1, msg2Plain);
    assert.equal(env2.ciphertext.includes("Hello Alice"), false);

    const decryptedByAlice = await aliceWeb.decryptText("bob", 1, env2);
    assert.equal(decryptedByAlice, msg2Plain);

    // Wrong recipient (Eve) cannot decrypt Alice -> Bob ciphertext
    await assert.rejects(() => eveAndroid.decryptText("alice", 1, env1));
  });

  it("rejects invalid bundle signatures, enforces fail-closed identity change warnings, and recovers after session reset", async () => {
    const alice = await NarayanE2EEClient.create({
      userId: "alice",
      deviceId: "alice_web_1",
      signalDeviceId: 1,
      platform: "web"
    });
    const bobOld = await NarayanE2EEClient.create({
      userId: "bob",
      deviceId: "bob_android_1",
      signalDeviceId: 1,
      platform: "android"
    });
    const bobReinstalled = await NarayanE2EEClient.create({
      userId: "bob",
      deviceId: "bob_android_1",
      signalDeviceId: 1,
      platform: "android"
    });

    await alice.buildRegistrationPayload({ ecOneTimePreKeyCount: 2, kemOneTimePreKeyCount: 2 });
    const bobOldReg = await bobOld.buildRegistrationPayload({ ecOneTimePreKeyCount: 2, kemOneTimePreKeyCount: 2 });
    const bobNewReg = await bobReinstalled.buildRegistrationPayload({ ecOneTimePreKeyCount: 2, kemOneTimePreKeyCount: 2 });

    // Forged signature rejected client-side
    const tamperedBundle = toClaimedBundle("bob", "bob_android_1", bobOldReg, 0);
    tamperedBundle.ecSignedPreKey = {
      ...tamperedBundle.ecSignedPreKey,
      signature: tamperedBundle.ecSignedPreKey.signature.startsWith("A")
        ? `B${tamperedBundle.ecSignedPreKey.signature.slice(1)}`
        : `A${tamperedBundle.ecSignedPreKey.signature.slice(1)}`
    };
    await assert.rejects(
      () => alice.establishSession(tamperedBundle),
      InvalidKeyBundleError
    );

    // Legitimate initial session
    await alice.establishSession(toClaimedBundle("bob", "bob_android_1", bobOldReg, 0));
    const initial = await alice.encryptText("bob", 1, "Before reinstall");
    assert.equal(await bobOld.decryptText("alice", 1, initial), "Before reinstall");

    // Bob reinstalls -> identity changes -> Alice MUST fail closed with IdentityChangedError
    await assert.rejects(
      () => alice.establishSession(toClaimedBundle("bob", "bob_android_1", bobNewReg, 0)),
      IdentityChangedError
    );

    // User verifies new safety number and explicitly accepts identity rotation
    await alice.acceptIdentityRotation("bob", 1, bobNewReg.identity);
    await alice.establishSession(toClaimedBundle("bob", "bob_android_1", bobNewReg, 0));

    const afterRotate = await alice.encryptText("bob", 1, "After verified rotation");
    assert.equal(await bobReinstalled.decryptText("alice", 1, afterRotate), "After verified rotation");

    // Controlled session reset and recovery with rotated signed prekeys
    const rotated = await bobReinstalled.rotateSignedPreKeys();
    assert.ok(rotated.ecSignedPreKey);
    assert.ok(rotated.kemLastResortPreKey);
    assert.equal(await verifySignedEcPreKey(bobNewReg.identity, rotated.ecSignedPreKey), true);
    assert.equal(await verifySignedKemPreKey(bobNewReg.identity, rotated.kemLastResortPreKey), true);

    await alice.resetSession("bob", 1);
    assert.equal(await alice.hasSession("bob", 1), false);

    await alice.establishSession({
      userId: "bob",
      deviceId: "bob_android_1",
      signalDeviceId: bobNewReg.signalDeviceId,
      registrationId: bobNewReg.registrationId,
      identity: bobNewReg.identity,
      ecSignedPreKey: rotated.ecSignedPreKey,
      ecOneTimePreKey: bobNewReg.ecOneTimePreKeys[1] ?? null,
      kemLastResortPreKey: rotated.kemLastResortPreKey,
      kemOneTimePreKey: bobNewReg.kemOneTimePreKeys[1] ?? null
    });

    const recovered = await alice.encryptText("bob", 1, "Session recovered!");
    assert.equal(await bobReinstalled.decryptText("alice", 1, recovered), "Session recovered!");
  });
});
