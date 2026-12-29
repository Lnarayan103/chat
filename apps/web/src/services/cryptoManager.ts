import type { NarayanApiClient } from "@narayan-chat/api-client";
import {
  NarayanE2EEClient,
  NarayanMlsClient,
  type SafetyNumber
} from "@narayan-chat/crypto";
import {
  MLS_CIPHERSUITE_NAME,
  type EncryptedMessageDTO,
  type GroupEpochDTO,
  type GroupMessageDTO,
  type GroupWelcomeDTO
} from "@narayan-chat/shared";

/**
 * Manages live browser-side Signal Protocol (1:1) and RFC 9420 MLS (group) clients.
 *
 * SECURITY NOTE (Phase 11B -> 11D):
 * - Private keys and ratchet states NEVER leave the browser.
 * - In Phase 11B, cryptographic session state runs in browser RAM via InMemorySignalProtocolStore.
 *   Encrypted persistent browser storage (OPFS / encrypted IndexedDB) lands in Phase 11D so
 *   sessions survive full page reloads.
 */
export class WebCryptoManager {
  private readonly userId: string;
  private readonly deviceId: string;
  private readonly api: NarayanApiClient;
  private signalClient: NarayanE2EEClient | null = null;
  private mlsClient: NarayanMlsClient | null = null;
  private initialized = false;
  private readonly peerSignalDeviceIdCache = new Map<string, number>();

  constructor(params: { userId: string; deviceId: string; api: NarayanApiClient }) {
    this.userId = params.userId;
    this.deviceId = params.deviceId;
    this.api = params.api;
  }

  async init(): Promise<{ signalReady: boolean; mlsReady: boolean; keysNote: string | null }> {
    if (this.initialized) {
      return { signalReady: Boolean(this.signalClient), mlsReady: Boolean(this.mlsClient), keysNote: null };
    }

    let keysNote: string | null = null;

    // 1. Initialize Signal 1:1 PQXDH + Double Ratchet client
    const signal = await NarayanE2EEClient.create({
      userId: this.userId,
      deviceId: this.deviceId,
      signalDeviceId: 1,
      platform: "web"
    });
    this.signalClient = signal;

    try {
      const payload = await signal.buildRegistrationPayload({
        ecOneTimePreKeyCount: 5,
        kemOneTimePreKeyCount: 5
      });
      await this.api.registerKeys(payload);
    } catch (err) {
      // If a previous browser session already pinned an identity key on this deviceId,
      // notify the user honestly (Phase 11D adds persistent encrypted local key storage).
      const message = err instanceof Error ? err.message : String(err);
      keysNote = message.includes("IDENTITY") || message.includes("409") || message.includes("already")
        ? "Device already has a pinned identity key on the server (Phase 11D adds persistent encrypted IndexedDB/OPFS storage across reloads)."
        : `Key registration notice: ${message}`;
    }

    // 2. Initialize RFC 9420 MLS group encryption client & upload fresh KeyPackages
    const mls = await NarayanMlsClient.create({
      userId: this.userId,
      deviceId: this.deviceId,
      platform: "web"
    });
    this.mlsClient = mls;

    try {
      const keyPackages = await mls.generateKeyPackages(5);
      await this.api.uploadMlsKeyPackages({ ciphersuite: MLS_CIPHERSUITE_NAME, keyPackages });
    } catch {
      // Best-effort replenish
    }

    this.initialized = true;
    return { signalReady: true, mlsReady: true, keysNote };
  }

  async ensurePeerSession(peerUserId: string): Promise<number> {
    if (!this.signalClient) {
      throw new Error("Signal client not initialized");
    }

    const cachedDevId = this.peerSignalDeviceIdCache.get(peerUserId);
    if (cachedDevId !== undefined && (await this.signalClient.hasSession(peerUserId, cachedDevId))) {
      return cachedDevId;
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

  async encryptPrivateMessage(peerUserId: string, plaintext: string): Promise<{
    ciphertext: string;
    protocolVersion: number;
  }> {
    if (!this.signalClient) {
      throw new Error("Signal client not initialized");
    }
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

  // --- RFC 9420 MLS Group Methods ---

  async createMlsGroup(name: string, description = "") {
    if (!this.mlsClient) {
      throw new Error("MLS client not initialized");
    }
    const mlsGroupId = `grp_${crypto.randomUUID().replace(/-/g, "")}`;
    const genesis = await this.mlsClient.createGroup(mlsGroupId);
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
      return true;
    } catch {
      return false;
    }
  }

  async applyGroupCommit(mlsGroupId: string, epoch: GroupEpochDTO): Promise<number | null> {
    if (!this.mlsClient || !epoch.commitMessage) return null;
    if (!this.mlsClient.hasGroup(mlsGroupId)) return null;
    try {
      return await this.mlsClient.processCommit(mlsGroupId, epoch.commitMessage);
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
    if (!kp) throw new Error("Target user has no available MLS KeyPackages (they need to open the app)");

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
      return res;
    } catch (err) {
      commit.rollback();
      throw err;
    }
  }

  async removeMemberFromGroup(groupId: string, mlsGroupId: string, targetUserId: string, targetDeviceId: string, leafIndex: number) {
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
      return res;
    } catch (err) {
      commit.rollback();
      throw err;
    }
  }

  async encryptGroupMessage(mlsGroupId: string, plaintext: string): Promise<{
    ciphertext: string;
    epoch: number;
  }> {
    if (!this.mlsClient) throw new Error("MLS client not initialized");
    if (!this.mlsClient.hasGroup(mlsGroupId)) {
      throw new Error("Local MLS group state not initialized in this browser session");
    }
    return await this.mlsClient.encryptApplicationMessage(mlsGroupId, plaintext);
  }

  async decryptGroupMessage(mlsGroupId: string, message: GroupMessageDTO): Promise<string | null> {
    if (!this.mlsClient) return null;
    if (!this.mlsClient.hasGroup(mlsGroupId)) return null;
    if (message.senderId === this.userId && message.senderDeviceId === this.deviceId) {
      return null;
    }
    try {
      return await this.mlsClient.decryptApplicationMessage(mlsGroupId, message.ciphertext);
    } catch {
      return null;
    }
  }
}
