import type { NarayanApiClient } from "@narayan-chat/api-client";
import {
  NarayanE2EEClient,
  NarayanMlsClient,
  StoreCorruptionError,
  getVaultJson,
  setVaultJson,
  type CryptoSelfTestResult,
  type MlsStateSnapshot,
  type SafetyNumber
} from "@narayan-chat/crypto";
import {
  expoStore,
  resetExpoStore,
  type ExpoSignalProtocolStore
} from "@open-e2ee/signal-protocol-sdk/local/store/expo";
import {
  MLS_CIPHERSUITE_NAME,
  type EncryptedMessageDTO,
  type GroupEpochDTO,
  type GroupMessageDTO,
  type GroupWelcomeDTO
} from "@narayan-chat/shared";
import {
  AndroidSqlCipherVault,
  getAndroidKeystoreCapabilityReport,
  type KeystoreCapabilityReport
} from "./androidSqlCipherVault";
import { runHermesCryptoSelfTest } from "./hermesPolyfill";

const MLS_SNAPSHOT_KEY = "mls_state_snapshot_v1";
const REGISTERED_FLAG_KEY = "signal_keys_registered_v1";
const PLAINTEXT_CACHE_KEY = "local_plaintext_cache_v1";

function sanitizeStoreName(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 48);
}

export interface AndroidCryptoStatus {
  ready: boolean;
  signalReady: boolean;
  mlsReady: boolean;
  sqlCipherProvider: string | null;
  sqlCipherVersion: string | null;
  mlsProvider: "noble" | "default" | null;
  keystore: KeystoreCapabilityReport;
  selfTest: CryptoSelfTestResult | null;
  errorCode: string | null;
  errorMessage: string | null;
  notes: string[];
}

/**
 * Android-side persistent E2EE manager (Phase 11D):
 * - Runs Hermes crypto primitive self-test before opening stores.
 * - Uses Signal SDK's `expoStore` (SQLCipher database + Keystore master key via expo-secure-store)
 *   for identity keys, signed/KEM prekeys, OTPs, and Double Ratchet sessions.
 * - Uses `AndroidSqlCipherVault` for RFC 9420 MLS group states, local private KeyPackages,
 *   and bounded local plaintext cache.
 * - Uses `ts-mls` `nobleCryptoProvider` when `crypto.subtle` is absent on Hermes.
 * - Fails closed if SQLCipher is missing (e.g. Expo Go), key is lost, or self-test fails.
 */
export class AndroidCryptoManager {
  private readonly userId: string;
  private readonly deviceId: string;
  private readonly api: NarayanApiClient;
  private readonly signalDbName: string;
  private readonly vault: AndroidSqlCipherVault;
  private signalStore: ExpoSignalProtocolStore | null = null;
  private signalClient: NarayanE2EEClient | null = null;
  private mlsClient: NarayanMlsClient | null = null;
  private readonly peerSignalDeviceIdCache = new Map<string, number>();
  private plaintextCache = new Map<string, string>();
  private initialized = false;

  constructor(params: { userId: string; deviceId: string; api: NarayanApiClient }) {
    this.userId = params.userId;
    this.deviceId = params.deviceId;
    this.api = params.api;
    const scope = sanitizeStoreName(`${params.userId}_${params.deviceId}`);
    this.signalDbName = `narayan_signal_${scope}.db`;
    this.vault = new AndroidSqlCipherVault({ namespace: scope });
  }

  async init(): Promise<AndroidCryptoStatus> {
    const keystore = getAndroidKeystoreCapabilityReport();
    if (this.initialized && this.signalClient && this.mlsClient) {
      return {
        ready: true,
        signalReady: true,
        mlsReady: true,
        sqlCipherProvider: this.vault.getCipherProvider(),
        sqlCipherVersion: this.vault.getCipherVersion(),
        mlsProvider: this.mlsClient.providerKind,
        keystore,
        selfTest: null,
        errorCode: null,
        errorMessage: null,
        notes: []
      };
    }

    const notes: string[] = [];

    // 1. Verify runtime cryptographic primitives (never assume expo-crypto == WebCrypto)
    const selfTest = await runHermesCryptoSelfTest();
    if (!selfTest.ok) {
      return {
        ready: false,
        signalReady: false,
        mlsReady: false,
        sqlCipherProvider: null,
        sqlCipherVersion: null,
        mlsProvider: null,
        keystore,
        selfTest,
        errorCode: "HERMES_CRYPTO_SELFTEST_FAILED",
        errorMessage: `Runtime crypto self-test failed: ${selfTest.errors.join("; ")}`,
        notes
      };
    }

    // 2. Open SQLCipher vault for MLS state + local plaintext cache
    let sqlCipherVersion: string;
    let sqlCipherProvider: string;
    try {
      const opened = await this.vault.open();
      sqlCipherVersion = opened.cipherVersion;
      sqlCipherProvider = opened.cipherProvider;
    } catch (err) {
      const code = err instanceof StoreCorruptionError ? err.code : "SQLCIPHER_OPEN_FAILED";
      return {
        ready: false,
        signalReady: false,
        mlsReady: false,
        sqlCipherProvider: null,
        sqlCipherVersion: null,
        mlsProvider: null,
        keystore,
        selfTest,
        errorCode: code,
        errorMessage: err instanceof Error ? err.message : String(err),
        notes
      };
    }

    // 3. Open Signal SDK SQLCipher store (key stored in expo-secure-store)
    try {
      const store = await expoStore({
        name: this.signalDbName,
        encryptionAtRest: true
      });
      this.signalStore = store;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const code = msg.includes("LOCAL_STORE_KEY_LOST")
        ? "LOCAL_STORE_KEY_LOST"
        : msg.includes("SQLCipher")
          ? "SQLCIPHER_UNAVAILABLE"
          : "SIGNAL_STORE_OPEN_FAILED";
      return {
        ready: false,
        signalReady: false,
        mlsReady: false,
        sqlCipherProvider,
        sqlCipherVersion,
        mlsProvider: null,
        keystore,
        selfTest,
        errorCode: code,
        errorMessage: msg,
        notes
      };
    }

    // 4. Initialize Signal 1:1 client on persistent SQLCipher store
    const signal = await NarayanE2EEClient.create({
      userId: this.userId,
      deviceId: this.deviceId,
      signalDeviceId: 1,
      platform: "android",
      // Both packages resolve @open-e2ee/signal-protocol-sdk@15.3.1; pnpm creates distinct
      // peer-dep hashes (expo-sqlite present in apps/mobile), breaking nominal Base64 brands.
      storage: this.signalStore as unknown as Parameters<typeof NarayanE2EEClient.create>[0]["storage"]
    });
    this.signalClient = signal;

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
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("IDENTITY") || msg.includes("409") || msg.includes("already")) {
          await setVaultJson(this.vault, REGISTERED_FLAG_KEY, { registered: true });
        } else {
          notes.push(`Signal key registration notice: ${msg}`);
        }
      }
    }

    // 5. Restore encrypted local plaintext cache
    try {
      const savedCache = await getVaultJson<Record<string, string>>(this.vault, PLAINTEXT_CACHE_KEY);
      if (savedCache) {
        this.plaintextCache = new Map(Object.entries(savedCache));
      }
    } catch {
      notes.push("Local encrypted plaintext cache could not be decoded and was reset.");
      this.plaintextCache.clear();
    }

    // 6. Initialize RFC 9420 MLS client using Hermes-compatible nobleCryptoProvider
    const mls = await NarayanMlsClient.create({
      userId: this.userId,
      deviceId: this.deviceId,
      platform: "android",
      cryptoProvider: "noble"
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
      notes.push(`MLS state restore warning: ${err instanceof Error ? err.message : String(err)}`);
    }

    this.initialized = true;
    return {
      ready: true,
      signalReady: true,
      mlsReady: true,
      sqlCipherProvider,
      sqlCipherVersion,
      mlsProvider: mls.providerKind,
      keystore,
      selfTest,
      errorCode: null,
      errorMessage: null,
      notes
    };
  }

  /**
   * Explicit user-approved recovery when Android Keystore key is lost or DB file is corrupted.
   * Destroys local unreadable databases so the user can re-register clean keys (old sessions
   * cannot be recovered once the wrapping key is gone).
   */
  async resetCorruptedLocalStores(): Promise<void> {
    await this.close();
    await this.vault.destroyAndReset();
    const reopened = await resetExpoStore({
      name: this.signalDbName,
      encryptionAtRest: true
    });
    await reopened.close();
  }

  async rotateVaultKey(): Promise<void> {
    await this.vault.rotateDatabaseKey();
  }

  private async persistMlsState(): Promise<void> {
    if (!this.mlsClient) return;
    await setVaultJson(this.vault, MLS_SNAPSHOT_KEY, this.mlsClient.exportSnapshot());
  }

  async cachePlaintext(key: string, plaintext: string): Promise<void> {
    this.plaintextCache.set(key, plaintext);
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

  async computeSafetyNumber(peerUserId: string): Promise<SafetyNumber | null> {
    if (!this.signalClient) return null;
    const userKeys = await this.api.getUserKeys(peerUserId);
    const peerDevice = userKeys.devices[0];
    if (!peerDevice) return null;
    return await this.signalClient.getSafetyNumber(peerUserId, peerDevice.identity);
  }

  hasMlsGroup(mlsGroupId: string): boolean {
    return Boolean(this.mlsClient?.hasGroup(mlsGroupId));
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

  async encryptGroupMessage(
    mlsGroupId: string,
    plaintext: string
  ): Promise<{ ciphertext: string; epoch: number }> {
    if (!this.mlsClient) throw new Error("MLS client not initialized");
    if (!this.mlsClient.hasGroup(mlsGroupId)) {
      throw new Error("Local MLS group state not initialized on this device");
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

  async close(): Promise<void> {
    this.initialized = false;
    this.signalClient = null;
    this.mlsClient = null;
    if (this.signalStore) {
      await this.signalStore.close().catch(() => undefined);
      this.signalStore = null;
    }
    await this.vault.close().catch(() => undefined);
  }
}
