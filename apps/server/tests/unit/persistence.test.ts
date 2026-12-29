import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import {
  InMemorySignalProtocolStore,
  NarayanE2EEClient,
  NarayanMlsClient,
  StoreCorruptionError,
  createInMemoryRawBackingStore,
  createWrappedKeyVault,
  getVaultJson,
  runCryptoPrimitiveSelfTest,
  setVaultJson
} from "@narayan-chat/crypto";

describe("Phase 11D — Encrypted Vault Persistence & Hermes Crypto", () => {
  it("passes runtime crypto primitive self-test (CSPRNG, SHA-256, AES-256-GCM, noble MLS, Ed25519)", async () => {
    const res = await runCryptoPrimitiveSelfTest();
    assert.equal(res.ok, true, `Self-test failed: ${res.errors.join("; ")}`);
    assert.equal(res.checks.csprng, true);
    assert.equal(res.checks.sha256, true);
    assert.equal(res.checks.aes256Gcm, true);
    assert.equal(res.checks.mlsCiphersuite, true);
    assert.equal(res.checks.ed25519SignVerify, true);
  });

  it("encrypts/decrypts JSON and binary entries with fresh IVs and rejects AAD swap, corruption, magic/schema errors", async () => {
    const backing = createInMemoryRawBackingStore();
    const kek = crypto.randomBytes(32);
    const vault = createWrappedKeyVault({
      namespace: "test-android-vault",
      initialKek: kek,
      backing
    });

    await setVaultJson(vault, "mls_snapshot", { epoch: 3, secret: "never-plaintext" });
    await setVaultJson(vault, "other_entry", { epoch: 99, secret: "other" });

    // Confirm raw backing bytes never contain plaintext JSON
    const rawMls = await backing.get("mls_snapshot");
    assert.ok(rawMls);
    assert.equal(Buffer.from(rawMls).toString("utf8").includes("never-plaintext"), false);

    // Fresh IV on overwrite
    await setVaultJson(vault, "mls_snapshot", { epoch: 3, secret: "never-plaintext" });
    const rawMls2 = await backing.get("mls_snapshot");
    assert.ok(rawMls2);
    assert.notDeepEqual(rawMls.subarray(5, 17), rawMls2.subarray(5, 17));

    // AAD record-swap attack: copying ciphertext of other_entry under mls_snapshot must fail
    const rawOther = await backing.get("other_entry");
    assert.ok(rawOther);
    await backing.set("mls_snapshot", rawOther);
    await assert.rejects(
      () => vault.getBytes("mls_snapshot"),
      (err: unknown) => err instanceof StoreCorruptionError && err.code === "DECRYPTION_AUTH_FAILED"
    );

    // Truncated record rejected
    await backing.set("short", new Uint8Array([1, 2, 3]));
    await assert.rejects(
      () => vault.getBytes("short"),
      (err: unknown) => err instanceof StoreCorruptionError && err.code === "TRUNCATED_RECORD"
    );

    // Bad magic rejected
    const badMagic = new Uint8Array(rawOther);
    badMagic[0] = 0x00;
    await backing.set("bad_magic", badMagic);
    await assert.rejects(
      () => vault.getBytes("bad_magic"),
      (err: unknown) => err instanceof StoreCorruptionError && err.code === "INVALID_MAGIC"
    );

    // Schema version mismatch rejected
    const badVer = new Uint8Array(rawOther);
    badVer[4] = 99;
    await backing.set("bad_ver", badVer);
    await assert.rejects(
      () => vault.getBytes("bad_ver"),
      (err: unknown) => err instanceof StoreCorruptionError && err.code === "SCHEMA_VERSION_MISMATCH"
    );

    const integrity = await vault.verifyIntegrity();
    assert.equal(integrity.ok, false);
    assert.ok(integrity.corruptedKeys.includes("mls_snapshot"));
    assert.ok(integrity.corruptedKeys.includes("bad_magic"));
  });

  it("rotates KEK preserving all vault entries and locking out the old key", async () => {
    const backing = createInMemoryRawBackingStore();
    const oldKek = crypto.randomBytes(32);
    const newKek = crypto.randomBytes(32);

    const vault = createWrappedKeyVault({
      namespace: "rotation-test",
      initialKek: oldKek,
      backing
    });

    await setVaultJson(vault, "k1", { value: "alpha" });
    await setVaultJson(vault, "k2", { value: "beta" });

    const rotated = await vault.rotateKey(newKek);
    assert.equal(rotated.rotatedEntries, 2);
    assert.equal(rotated.newKeyVersion, 2);

    assert.deepEqual(await getVaultJson(vault, "k1"), { value: "alpha" });
    assert.deepEqual(await getVaultJson(vault, "k2"), { value: "beta" });
    assert.equal((await vault.verifyIntegrity()).ok, true);

    // Old KEK can no longer decrypt rotated entries
    const oldReader = createWrappedKeyVault({
      namespace: "rotation-test",
      initialKek: oldKek,
      backing
    });
    await assert.rejects(
      () => oldReader.getBytes("k1"),
      (err: unknown) => err instanceof StoreCorruptionError && err.code === "DECRYPTION_AUTH_FAILED"
    );

    // New KEK decrypts cleanly after simulated restart
    const newReader = createWrappedKeyVault({
      namespace: "rotation-test",
      initialKek: newKek,
      backing
    });
    assert.deepEqual(await getVaultJson(newReader, "k1"), { value: "alpha" });
  });

  it("persists and restores MLS nobleCryptoProvider state across restart and rejects owner/version mismatch", async () => {
    const androidA = await NarayanMlsClient.create({
      userId: "alice",
      deviceId: "android_1",
      platform: "android",
      cryptoProvider: "noble"
    });
    const androidB = await NarayanMlsClient.create({
      userId: "bob",
      deviceId: "android_2",
      platform: "android",
      cryptoProvider: "noble"
    });

    assert.equal(androidA.providerKind, "noble");
    assert.equal(androidB.providerKind, "noble");

    const bobKps = await androidB.generateKeyPackages(2);
    await androidA.createGroup("grp_persist_unit");
    const addCommit = await androidA.commitAddMember(
      "grp_persist_unit",
      bobKps[0]!,
      "bob",
      "android_2"
    );
    addCommit.accept();

    // Persist both MLS clients into encrypted vaults
    const vaultA = createWrappedKeyVault({
      namespace: "alice-mls",
      initialKek: crypto.randomBytes(32),
      backing: createInMemoryRawBackingStore()
    });
    const vaultB = createWrappedKeyVault({
      namespace: "bob-mls",
      initialKek: crypto.randomBytes(32),
      backing: createInMemoryRawBackingStore()
    });

    const snapA = androidA.exportSnapshot();
    const snapB = androidB.exportSnapshot();
    await setVaultJson(vaultA, "mls", snapA);
    await setVaultJson(vaultB, "mls", snapB);

    // Recreate both clients from scratch (simulated app restart)
    const aliceRestarted = await NarayanMlsClient.create({
      userId: "alice",
      deviceId: "android_1",
      platform: "android",
      cryptoProvider: "noble"
    });
    aliceRestarted.importSnapshot((await getVaultJson(vaultA, "mls"))!);

    const bobRestarted = await NarayanMlsClient.create({
      userId: "bob",
      deviceId: "android_2",
      platform: "android",
      cryptoProvider: "noble"
    });
    bobRestarted.importSnapshot((await getVaultJson(vaultB, "mls"))!);

    // Bob joins Welcome AFTER restart using restored private KeyPackage
    await bobRestarted.joinFromWelcome({
      mlsGroupId: "grp_persist_unit",
      welcomeMessage: addCommit.welcomeMessage!,
      ratchetTree: addCommit.ratchetTree
    });

    const enc = await aliceRestarted.encryptApplicationMessage(
      "grp_persist_unit",
      "Hello after Hermes noble restart!"
    );
    const dec = await bobRestarted.decryptApplicationMessage("grp_persist_unit", enc.ciphertext);
    assert.equal(dec, "Hello after Hermes noble restart!");

    // Reject snapshot owner mismatch
    const wrongOwner = await NarayanMlsClient.create({
      userId: "mallory",
      deviceId: "android_x",
      platform: "android",
      cryptoProvider: "noble"
    });
    assert.throws(() => wrongOwner.importSnapshot(snapA), /owner mismatch|mismatch/i);

    // Reject snapshot schema version mismatch
    assert.throws(
      () => aliceRestarted.importSnapshot({ ...snapA, version: 99 as 1 }),
      /version/i
    );
  });

  it("recovers Signal 1:1 Double Ratchet session after simulated client restart from persistent store", async () => {
    const aliceStore = new InMemorySignalProtocolStore();
    const bobStore = new InMemorySignalProtocolStore();

    const alice1 = await NarayanE2EEClient.create({
      userId: "alice",
      deviceId: "web_1",
      signalDeviceId: 1,
      platform: "web",
      storage: aliceStore
    });
    const bob1 = await NarayanE2EEClient.create({
      userId: "bob",
      deviceId: "android_1",
      signalDeviceId: 1,
      platform: "android",
      storage: bobStore
    });

    const bobBundle = await bob1.buildRegistrationPayload({
      ecOneTimePreKeyCount: 2,
      kemOneTimePreKeyCount: 2
    });
    await alice1.establishSession({
      userId: "bob",
      deviceId: "android_1",
      signalDeviceId: 1,
      registrationId: bobBundle.registrationId,
      identity: bobBundle.identity,
      ecSignedPreKey: bobBundle.ecSignedPreKey,
      kemLastResortPreKey: bobBundle.kemLastResortPreKey,
      ecOneTimePreKey: bobBundle.ecOneTimePreKeys[0] ?? null,
      kemOneTimePreKey: bobBundle.kemOneTimePreKeys[0] ?? null
    });

    const msg1 = await alice1.encryptText("bob", 1, "Before restart");
    assert.equal(await bob1.decryptText("alice", 1, msg1), "Before restart");

    // Simulate full process/browser restart keeping only the underlying persistent stores
    const alice2 = await NarayanE2EEClient.create({
      userId: "alice",
      deviceId: "web_1",
      signalDeviceId: 1,
      platform: "web",
      storage: aliceStore
    });
    const bob2 = await NarayanE2EEClient.create({
      userId: "bob",
      deviceId: "android_1",
      signalDeviceId: 1,
      platform: "android",
      storage: bobStore
    });

    assert.equal(await alice2.hasSession("bob", 1), true);
    assert.equal(await bob2.hasSession("alice", 1), true);

    const msg2 = await bob2.encryptText("alice", 1, "Reply after restart");
    assert.equal(await alice2.decryptText("bob", 1, msg2), "Reply after restart");
  });
});
