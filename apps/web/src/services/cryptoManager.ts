import type { NarayanApiClient } from "@narayan-chat/api-client";
import {
  NarayanE2EEClient,
  NarayanMlsClient,
  WebEncryptedIndexedDbVault,
  getVaultJson,
  setVaultJson,
  type MlsStateSnapshot,
  type SafetyNumber
} from "@narayan-chat/crypto";
import { indexedDbStore } from "@open-e2ee/signal-protocol-sdk/local/store/web";
import {
  MLS_CIPHERSUITE_NAME,
  type EncryptedMessageDTO,
  type GroupEpochDTO,
  type GroupMessageDTO,
  type GroupWelcomeDTO
} from "@narayan-chat/shared";

const MLS_SNAPSHOT_KEY = "mls_state_snapshot_v1";
const REGISTERED_FLAG_KEY = "signal_keys_registered_v1";
const PLAINTEXT_CACHE_KEY = "local_plaintext_cache_v1";

/**
 * Browser-side E2EE manager with PERSISTENT storage (Phase 11D / audited in 11F):
 * - Signal 1:1 identity, signed prekeys, OTPs, and Double Ratchet sessions persist in
 *   the Signal SDK's `IndexedDbSignalProtocolStore` (`signal-protocol-storage`).
 *   AUDIT NOTE: Record values ARE encrypted with AES-256-GCM, BUT the SDK stores the raw
 *   32-byte `databaseKey` in plaintext inside the SAME IndexedDB (`metadata['databaseKey']`,
 *   `custody: "same-origin"`) and shares one DB name per origin.
 * - RFC 9420 MLS group states, local private KeyPackages, and local decrypted message cache
 *   persist in `WebEncryptedIndexedDbVault` protected by a NON-EXTRACTABLE WebCrypto
 *   AES-GCM-256 CryptoKey (`extractable: false`) in a per-account IndexedDB database.
 *
 * SECURITY BOUNDARY NOTE:
 * Neither store protects against active same-origin XSS. Pair with strict CSP and migrate
 * refresh tokens to HttpOnly; Secure; SameSite=Strict cookies before production
 * (see docs/auth-cookie-architecture.md and docs/phase-11f-acceptance.md).
 */
export class WebCryptoManager {
  private readonly userId: string;
  private readonly deviceId: string;
  private readonly api: NarayanApiClient;
  private readonly vault: WebEncryptedIndexedDbVault;
  private signalClient: NarayanE2EEClient | null = null;
  private mlsClient: NarayanMlsClient | null = null;
  private initialized = false;
  private readonly peerSignalDeviceIdCache = new Map<string, number>();
  private plaintextCache = new Map<string, string>();

  constructor(params: { userId: string; deviceId: string; api: NarayanApiClient }) {
    this.userId = params.userId;
    this.deviceId = params.deviceId;
    this.api = params.api;
    this.vault = new WebEncryptedIndexedDbVault({
      databaseName: `narayan_mls_${params.userId}_${params.deviceId}`
    });
  }

  async init(): Promise<{ signalReady: boolean; mlsReady: boolean; keysNote: string | null }> {
    if (this.initialized) {
      return {
        signalReady: Boolean(this.signalClient),
        mlsReady: Boolean(this.mlsClient),
        keysNote: null
      };
    }

    let keysNote: string | null = null;

    // 1. Open persistent IndexedDB Signal store (survives browser reloads & restarts)
    const signalStorage = await indexedDbStore();
    const signal = await NarayanE2EEClient.create({
      userId: this.userId,
      deviceId: this.deviceId,
      signalDeviceId: 1,
      platform: "web",
      // Both packages resolve @open-e2ee/signal-protocol-sdk@15.3.1; pnpm creates distinct
      // peer-dep hashes (idb present in apps/web), breaking nominal unique-symbol Base64 brands.
      storage: signalStorage as unknown as Parameters<typeof NarayanE2EEClient.create>[0]["storage"]
    });
    this.signalClient = signal;

    // Register public keys only on first initialization for this device (never overwrite!)
    const alreadyRegistered = await getVaultJson<{ registered: boolean }>(
      this.vault,
      REGISTERED_FLAG_KEY
    );
    if (!alreadyRegistered?.registered) {
      try {
        const payload = await signal.buildRegistrationPayload({
          ecOneTimePreKeyCount: 5,
          kemOneTimePreKeyCount: 5
        });
        await this.api.registerKeys(payload);
        await setVaultJson(this.vault, REGISTERED_FLAG_KEY, { registered: true });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // Server already has this device's identity key pinned from a previous registration
        if (message.includes("IDENTITY") || message.includes("409") || message.includes("already")) {
          await setVaultJson(this.vault, REGISTERED_FLAG_KEY, { registered: true });
        } else {
          keysNote = `Key registration notice: ${message}`;
        }
      }
    }

    // 2. Restore encrypted local message cache from non-extractable WebCrypto vault
    try {
      const savedCache = await getVaultJson<Record<string, string>>(this.vault, PLAINTEXT_CACHE_KEY);
      if (savedCache) {
        this.plaintextCache = new Map(Object.entries(savedCache));
      }
    } catch {
      keysNote = "Local encrypted message cache could not be decoded and was reset.";
      this.plaintextCache.clear();
    }

    // 3. Initialize RFC 9420 MLS client & restore persisted encrypted snapshot if present
    const mls = await NarayanMlsClient.create({
      userId: this.userId,
      deviceId: this.deviceId,
      platform: "web"
    });
    this.mlsClient = mls;

    try {
      const snapshot = await getVaultJson<MlsStateSnapshot>(this.vault, MLS_SNAPSHOT_KEY);
      if (snapshot) {
        mls.importSnapshot(snapshot);
      } else {
        const keyPackages = await mls.generateKeyPackages(5);
        await this.persistMlsState();
        await this.api.uploadMlsKeyPackages({ ciphersuite: MLS_CIPHERSUITE_NAME, keyPackages });
      }
    } catch (err) {
      keysNote =
        keysNote ??
        `MLS persistence warning: ${err instanceof Error ? err.message : String(err)}`;
    }

    this.initialized = true;
    return { signalReady: true, mlsReady: true, keysNote };
  }

  private async persistMlsState(): Promise<void> {
    if (!this.mlsClient) return;
    await setVaultJson(this.vault, MLS_SNAPSHOT_KEY, this.mlsClient.exportSnapshot());
  }

  async cachePlaintext(key: string, plaintext: string): Promise<void> {
    this.plaintextCache.set(key, plaintext);
    // Keep bounded (latest 500 entries) so IndexedDB stays fast
    if (this.plaintextCache.size > 500) {
      const firstKey = this.plaintextCache.keys().next().value;
      if (firstKey !== undefined) this.plaintextCache.delete(firstKey);
    }
    try {
      await setVaultJson(
        this.vault,
        PLAINTEXT_CACHE_KEY,
        Object.fromEntries(this.plaintextCache.entries())
      );
    } catch {
      // Non-fatal cache write error
    }
  }

  getCachedPlaintext(key: string): string | null {
    return this.plaintextCache.get(key) ?? null;
  }

  async ensurePeerSession(peerUserId: string): Promise<number> {
    if (!this.signalClient) throw new Error("Signal client not initialized");

    const cachedDevId = this.peerSignalDeviceIdCache.get(peerUserId);
    if (cachedDevId !== undefined && (await this.signalClient.hasSession(peerUserId, cachedDevId))) {
      return cachedDevId;
    }
    // Check persisted IndexedDB session even if memory cache was cleared by page reload
    if (await this.signalClient.hasSession(peerUserId, 1)) {
      this.peerSignalDeviceIdCache.set(peerUserId, 1);
      return 1;
    }

    const claim = await this.api.claimPreKeys({ userId: peerUserId });
    const bundle = claim.bundles[0];
    if (!bundle) {
      throw new Error("Recipient has no registered E2EE device keys yet");
    }
    await this.signalClient.establishSession(bundle);
    this.peerSignalDeviceIdCache.set(peerUserId, bundle.signalDeviceId);
    return bundle.signalDeviceId;
  }

  async encryptPrivateMessage(
    peerUserId: string,
    plaintext: string
  ): Promise<{ ciphertext: string; protocolVersion: number }> {
    if (!this.signalClient) throw new Error("Signal client not initialized");
    const signalDeviceId = await this.ensurePeerSession(peerUserId);
    return await this.signalClient.encryptText(peerUserId, signalDeviceId, plaintext);
  }

  async decryptPrivateMessage(message: EncryptedMessageDTO): Promise<string | null> {
    if (!this.signalClient) return null;
    if (message.senderId === this.userId) return null;
    if (message.protocolVersion !== 2) return null;

    try {
      const senderDevId = this.peerSignalDeviceIdCache.get(message.senderId) ?? 1;
      const plaintext = await this.signalClient.decryptText(message.senderId, senderDevId, {
        protocolVersion: message.protocolVersion,
        ciphertext: message.ciphertext
      });
      this.peerSignalDeviceIdCache.set(message.senderId, senderDevId);
      await this.cachePlaintext(message.id, plaintext);
      await this.cachePlaintext(message.clientMessageId, plaintext);
      return plaintext;
    } catch {
      return null;
    }
  }

  async resetPeerSession(peerUserId: string): Promise<void> {
    if (!this.signalClient) return;
    const devId = this.peerSignalDeviceIdCache.get(peerUserId) ?? 1;
    await this.signalClient.resetSession(peerUserId, devId);
    this.peerSignalDeviceIdCache.delete(peerUserId);
  }

  async computeSafetyNumber(peerUserId: string): Promise<SafetyNumber | null> {
    if (!this.signalClient) return null;
    const userKeys = await this.api.getUserKeys(peerUserId);
    const peerDevice = userKeys.devices[0];
    if (!peerDevice) return null;
    return await this.signalClient.getSafetyNumber(peerUserId, peerDevice.identity);
  }

  // --- RFC 9420 MLS Group Methods (every state transition persisted atomically!) ---

  async createMlsGroup(name: string, description = "") {
    if (!this.mlsClient) throw new Error("MLS client not initialized");
    const mlsGroupId = `grp_${crypto.randomUUID().replace(/-/g, "")}`;
    const genesis = await this.mlsClient.createGroup(mlsGroupId);
    await this.persistMlsState();
    const { group } = await this.api.createGroup({
      name,
      description,
      mlsGroupId: genesis.mlsGroupId,
      ciphersuite: genesis.ciphersuite,
      initialRatchetTree: genesis.ratchetTree
    });
    return group;
  }

  async joinFromWelcome(welcome: GroupWelcomeDTO): Promise<boolean> {
    if (!this.mlsClient) return false;
    if (this.mlsClient.hasGroup(welcome.mlsGroupId)) return true;
    try {
      await this.mlsClient.joinFromWelcome({
        mlsGroupId: welcome.mlsGroupId,
        welcomeMessage: welcome.welcomeMessage,
        ratchetTree: welcome.ratchetTree
      });
      await this.persistMlsState();
      return true;
    } catch {
      return false;
    }
  }

  async applyGroupCommit(mlsGroupId: string, epoch: GroupEpochDTO): Promise<number | null> {
    if (!this.mlsClient || !epoch.commitMessage) return null;
    if (!this.mlsClient.hasGroup(mlsGroupId)) return null;
    try {
      const nextEpoch = await this.mlsClient.processCommit(mlsGroupId, epoch.commitMessage);
      await this.persistMlsState();
      return nextEpoch;
    } catch {
      return null;
    }
  }

  hasMlsGroup(mlsGroupId: string): boolean {
    return Boolean(this.mlsClient?.hasGroup(mlsGroupId));
  }

  async addMemberToGroup(groupId: string, mlsGroupId: string, targetUserId: string) {
    if (!this.mlsClient) throw new Error("MLS client not initialized");
    const { keyPackages } = await this.api.claimMlsKeyPackage({ userId: targetUserId });
    const kp = keyPackages[0];
    if (!kp) {
      throw new Error("Target user has no available MLS KeyPackages (they need to open the app)");
    }

    const commit = await this.mlsClient.commitAddMember(
      mlsGroupId,
      kp.keyPackage,
      kp.userId,
      kp.deviceId
    );
    try {
      const res = await this.api.commitGroupEpoch(groupId, {
        expectedEpoch: commit.expectedEpoch,
        action: "add",
        commitMessage: commit.commitMessage,
        ratchetTree: commit.ratchetTree,
        targetUserId: kp.userId,
        targetDeviceId: kp.deviceId,
        targetLeafIndex: commit.targetLeafIndex,
        newMemberRole: "member",
        welcomeTargets: commit.welcomeMessage
          ? [
              {
                userId: kp.userId,
                deviceId: kp.deviceId,
                leafIndex: commit.targetLeafIndex ?? 1,
                welcomeMessage: commit.welcomeMessage
              }
            ]
          : undefined
      });
      commit.accept();
      await this.persistMlsState();
      return res;
    } catch (err) {
      commit.rollback();
      throw err;
    }
  }

  async removeMemberFromGroup(
    groupId: string,
    mlsGroupId: string,
    targetUserId: string,
    targetDeviceId: string,
    leafIndex: number
  ) {
    if (!this.mlsClient) throw new Error("MLS client not initialized");
    const commit = await this.mlsClient.commitRemoveMember(mlsGroupId, leafIndex);
    try {
      const res = await this.api.commitGroupEpoch(groupId, {
        expectedEpoch: commit.expectedEpoch,
        action: "remove",
        commitMessage: commit.commitMessage,
        ratchetTree: commit.ratchetTree,
        targetUserId,
        targetDeviceId,
        targetLeafIndex: leafIndex
      });
      commit.accept();
      await this.persistMlsState();
      return res;
    } catch (err) {
      commit.rollback();
      throw err;
    }
  }

  async encryptGroupMessage(
    mlsGroupId: string,
    plaintext: string
  ): Promise<{ ciphertext: string; epoch: number }> {
    if (!this.mlsClient) throw new Error("MLS client not initialized");
    if (!this.mlsClient.hasGroup(mlsGroupId)) {
      throw new Error("Local MLS group state not initialized in this browser");
    }
    const enc = await this.mlsClient.encryptApplicationMessage(mlsGroupId, plaintext);
    await this.persistMlsState();
    return enc;
  }

  async decryptGroupMessage(mlsGroupId: string, message: GroupMessageDTO): Promise<string | null> {
    if (!this.mlsClient) return null;
    if (!this.mlsClient.hasGroup(mlsGroupId)) return null;
    if (message.senderId === this.userId && message.senderDeviceId === this.deviceId) {
      return null;
    }
    try {
      const plain = await this.mlsClient.decryptApplicationMessage(mlsGroupId, message.ciphertext);
      await this.persistMlsState();
      await this.cachePlaintext(message.id, plain);
      await this.cachePlaintext(message.clientMessageId, plain);
      return plain;
    } catch {
      return null;
    }
  }
}
