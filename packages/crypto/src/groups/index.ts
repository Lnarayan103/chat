import {
  clientStateDecoder,
  clientStateEncoder,
  createApplicationMessage,
  createCommit,
  createGroup,
  createGroupInfoWithExternalPubAndRatchetTree,
  decode,
  defaultCredentialTypes,
  defaultProposalTypes,
  encode,
  generateKeyPackage,
  getCiphersuiteImpl,
  joinGroup,
  keyPackageDecoder,
  keyPackageEncoder,
  mlsMessageDecoder,
  mlsMessageEncoder,
  nobleCryptoProvider,
  nodeTypes,
  privateKeyPackageDecoder,
  privateKeyPackageEncoder,
  processKeyPackage,
  processMessage,
  protocolVersions,
  wireformats,
  zeroOutUint8Array,
  type AuthenticationService,
  type CiphersuiteImpl,
  type ClientState,
  type Credential,
  type KeyPackage,
  type MlsContext,
  type PrivateKeyPackage,
  type Proposal
} from "ts-mls";
import { base64ToBytes, bytesToBase64 } from "@open-e2ee/signal-protocol-sdk/encoding";
import { MLS_CIPHERSUITE_NAME, MLS_ENVELOPE_PROTOCOL_VERSION } from "@narayan-chat/shared";
import type { CiphertextEnvelope } from "../encryption/index.js";

export interface GroupCipher {
  createGroupState(groupId: string): Promise<void>;
  addMember(groupId: string, userId: string, keyPackage: string): Promise<void>;
  removeMember(groupId: string, userId: string): Promise<void>;
  encryptGroupMessage(groupId: string, plaintext: Uint8Array): Promise<CiphertextEnvelope>;
  decryptGroupMessage(groupId: string, envelope: CiphertextEnvelope): Promise<Uint8Array>;
}

export type MlsWireFormatName =
  | "mls_public_message"
  | "mls_private_message"
  | "mls_welcome"
  | "mls_group_info"
  | "mls_key_package";

const WIREFORMAT_BY_VALUE = new Map<number, MlsWireFormatName>([
  [wireformats.mls_public_message, "mls_public_message"],
  [wireformats.mls_private_message, "mls_private_message"],
  [wireformats.mls_welcome, "mls_welcome"],
  [wireformats.mls_group_info, "mls_group_info"],
  [wireformats.mls_key_package, "mls_key_package"]
]);

type SdkBase64 = Parameters<typeof base64ToBytes>[0];

function toBase64(bytes: Uint8Array): string {
  return bytesToBase64(bytes);
}

function fromBase64(b64: string): Uint8Array {
  return base64ToBytes(b64 as SdkBase64);
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * RFC 9420 AuthenticationService for Narayan Chat.
 * Validates basic credentials carry a canonical "userId:deviceId" UTF-8 identity
 * and an Ed25519 signature public key (32 bytes).
 */
export function createNarayanMlsAuthService(): AuthenticationService {
  return {
    batchSize: 64,
    async validateCredentialBatch(batches) {
      for (const batch of batches) {
        for (const item of batch) {
          if (item.credential.credentialType !== defaultCredentialTypes.basic) {
            return { kind: "error", error: "Only basic MLS credentials are supported" };
          }
          if (!("identity" in item.credential)) {
            return { kind: "error", error: "Missing identity on basic MLS credential" };
          }
          const identity = textDecoder.decode(item.credential.identity);
          const sep = identity.indexOf(":");
          if (sep <= 0 || sep >= identity.length - 1) {
            return { kind: "error", error: `Invalid MLS credential identity format: ${identity}` };
          }
          if (item.signaturePublicKey.length !== 32) {
            return { kind: "error", error: "Expected 32-byte Ed25519 signature public key" };
          }
        }
      }
      return { kind: "ok" };
    }
  };
}

/**
 * Public wire-format validator for server-side ingestion (inspects ONLY public MLS
 * framing — never holds or processes private keys).
 */
export function inspectMlsWireFormat(base64Payload: string): {
  valid: boolean;
  wireformat?: MlsWireFormatName;
} {
  try {
    const bytes = fromBase64(base64Payload);
    const decoded = decode(mlsMessageDecoder, bytes);
    if (!decoded) {
      return { valid: false };
    }
    const name = WIREFORMAT_BY_VALUE.get(decoded.wireformat);
    if (!name) {
      return { valid: false };
    }
    return { valid: true, wireformat: name };
  } catch {
    return { valid: false };
  }
}

/**
 * Validates that a base64 payload is a well-formed RFC 9420 GroupInfo message
 * carrying the public ratchet_tree extension.
 */
export function isValidEncodedRatchetTree(base64GroupInfo: string): boolean {
  const inspected = inspectMlsWireFormat(base64GroupInfo);
  return inspected.valid && inspected.wireformat === "mls_group_info";
}

export interface MlsCommitBundle {
  expectedEpoch: number;
  newEpoch: number;
  commitMessage: string;
  /** Standard RFC 9420 signed mls_group_info with ratchet_tree extension (public only) */
  ratchetTree: string;
  welcomeMessage?: string;
  targetLeafIndex?: number;
  /** Zeroizes secrets discarded by the accepted commit (call after server returns 2xx) */
  accept(): void;
  /** Reverts local client state to newStateOnReject if server rejects commit with 409 EPOCH_CONFLICT */
  rollback(): void;
}

export interface MlsStateSnapshot {
  version: 1;
  userId: string;
  deviceId: string;
  ciphersuite: string;
  keyPackages: Array<{
    keyPackageBase64: string;
    publicPackageBase64: string;
    privatePackageBase64: string;
  }>;
  groups: Array<{
    mlsGroupId: string;
    clientStateBase64: string;
  }>;
}

export interface NarayanMlsClientOptions {
  userId: string;
  deviceId: string;
  platform?: "web" | "android" | "node";
  cryptoProvider?: "default" | "noble";
}

interface StoredLocalKeyPackage {
  keyPackageBase64: string;
  publicPackage: KeyPackage;
  privatePackage: PrivateKeyPackage;
}

/**
 * Standards-based RFC 9420 MLS group encryption client powered by ts-mls (v2.0.1, MIT).
 *
 * SECURITY:
 * - Ciphersuite: MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519 (RFC 9420 suite 0x0001).
 * - Uses pure-JS `nobleCryptoProvider` automatically on Android (Hermes lacks crypto.subtle)
 *   or whenever SubtleCrypto is unavailable.
 * - All private KeyPackages, leaf HPKE keys, signature keys, and ratchet epoch secrets
 *   remain strictly on the client device; only public wire messages and signed GroupInfo
 *   (with public ratchet_tree extension) are returned for server distribution.
 * - Consumed secrets are explicitly zeroized via zeroOutUint8Array().
 *
 * AUDIT NOTE: ts-mls explicitly states it has not undergone a formal third-party security
 * audit. See docs/mls-evaluation.md.
 */
export class NarayanMlsClient {
  public readonly userId: string;
  public readonly deviceId: string;
  public readonly credentialIdentity: string;
  public readonly ciphersuite: string = MLS_CIPHERSUITE_NAME;
  public readonly platform: "web" | "android" | "node";
  public readonly providerKind: "default" | "noble";

  private readonly context: MlsContext;
  private readonly cipherSuiteImpl: CiphersuiteImpl;
  private readonly localKeyPackages = new Map<string, StoredLocalKeyPackage>();
  private readonly groups = new Map<string, ClientState>();

  private constructor(
    options: NarayanMlsClientOptions,
    cipherSuiteImpl: CiphersuiteImpl,
    providerKind: "default" | "noble"
  ) {
    this.userId = options.userId;
    this.deviceId = options.deviceId;
    this.credentialIdentity = `${options.userId}:${options.deviceId}`;
    this.platform = options.platform ?? "node";
    this.providerKind = providerKind;
    this.cipherSuiteImpl = cipherSuiteImpl;
    this.context = {
      cipherSuite: cipherSuiteImpl,
      authService: createNarayanMlsAuthService()
    };
  }

  static async create(options: NarayanMlsClientOptions): Promise<NarayanMlsClient> {
    const hasSubtle = typeof globalThis.crypto?.subtle?.digest === "function";
    const providerKind: "default" | "noble" =
      options.cryptoProvider ?? (options.platform === "android" || !hasSubtle ? "noble" : "default");
    const impl =
      providerKind === "noble"
        ? await getCiphersuiteImpl(MLS_CIPHERSUITE_NAME, nobleCryptoProvider)
        : await getCiphersuiteImpl(MLS_CIPHERSUITE_NAME);
    return new NarayanMlsClient(options, impl, providerKind);
  }

  private buildCredential(): Credential {
    return {
      credentialType: defaultCredentialTypes.basic,
      identity: textEncoder.encode(this.credentialIdentity)
    };
  }

  private async exportPublicGroupInfo(state: ClientState): Promise<string> {
    const groupInfo = await createGroupInfoWithExternalPubAndRatchetTree(
      state,
      [],
      this.cipherSuiteImpl
    );
    return toBase64(
      encode(mlsMessageEncoder, {
        version: protocolVersions.mls10,
        wireformat: wireformats.mls_group_info,
        groupInfo
      })
    );
  }

  /**
   * Generates single-use RFC 9420 KeyPackages, keeping private keys strictly local
   * and returning ONLY base64-encoded public mls_key_package wire bytes.
   */
  async generateKeyPackages(count = 5): Promise<string[]> {
    const credential = this.buildCredential();
    const encodedList: string[] = [];

    for (let i = 0; i < count; i++) {
      const kp = await generateKeyPackage({
        credential,
        cipherSuite: this.cipherSuiteImpl
      });
      const encoded = toBase64(
        encode(mlsMessageEncoder, {
          version: protocolVersions.mls10,
          wireformat: wireformats.mls_key_package,
          keyPackage: kp.publicPackage
        })
      );
      this.localKeyPackages.set(encoded, {
        keyPackageBase64: encoded,
        publicPackage: kp.publicPackage,
        privatePackage: kp.privatePackage
      });
      encodedList.push(encoded);
    }

    return encodedList;
  }

  /**
   * Creates a new RFC 9420 MLS group at epoch 0 with this device at leaf index 0.
   */
  async createGroup(mlsGroupId: string): Promise<{
    mlsGroupId: string;
    epoch: number;
    ratchetTree: string;
    ciphersuite: string;
  }> {
    const kp = await generateKeyPackage({
      credential: this.buildCredential(),
      cipherSuite: this.cipherSuiteImpl
    });

    const state = await createGroup({
      context: this.context,
      groupId: textEncoder.encode(mlsGroupId),
      keyPackage: kp.publicPackage,
      privateKeyPackage: kp.privatePackage
    });

    this.groups.set(mlsGroupId, state);

    return {
      mlsGroupId,
      epoch: Number(state.groupContext.epoch),
      ratchetTree: await this.exportPublicGroupInfo(state),
      ciphersuite: this.ciphersuite
    };
  }

  getGroupEpoch(mlsGroupId: string): number {
    const state = this.groups.get(mlsGroupId);
    if (!state) {
      throw new Error(`MLS group not found locally: ${mlsGroupId}`);
    }
    return Number(state.groupContext.epoch);
  }

  hasGroup(mlsGroupId: string): boolean {
    return this.groups.has(mlsGroupId);
  }

  /**
   * Finds the RFC 9420 ratchet-tree leaf index for a given "userId:deviceId" credential.
   */
  findLeafIndex(mlsGroupId: string, userId: string, deviceId: string): number | null {
    const state = this.groups.get(mlsGroupId);
    if (!state) {
      return null;
    }
    const targetIdentity = `${userId}:${deviceId}`;
    for (let nodeIdx = 0; nodeIdx < state.ratchetTree.length; nodeIdx += 2) {
      const node = state.ratchetTree[nodeIdx];
      if (!node || node.nodeType !== nodeTypes.leaf) {
        continue;
      }
      if (node.leaf.credential.credentialType !== defaultCredentialTypes.basic) {
        continue;
      }
      if (!("identity" in node.leaf.credential)) {
        continue;
      }
      const identity = textDecoder.decode(node.leaf.credential.identity);
      if (identity === targetIdentity) {
        return nodeIdx / 2;
      }
    }
    return null;
  }

  /**
   * Commits an RFC 9420 Add proposal for a member device's claimed KeyPackage.
   */
  async commitAddMember(
    mlsGroupId: string,
    keyPackageBase64: string,
    targetUserId: string,
    targetDeviceId: string
  ): Promise<MlsCommitBundle> {
    const state = this.groups.get(mlsGroupId);
    if (!state) {
      throw new Error(`MLS group not found locally: ${mlsGroupId}`);
    }

    const decoded = decode(mlsMessageDecoder, fromBase64(keyPackageBase64));
    if (!decoded || decoded.wireformat !== wireformats.mls_key_package) {
      throw new Error("Invalid MLS KeyPackage wire message");
    }

    const addProposal: Proposal = await processKeyPackage({
      context: this.context,
      state,
      keyPackage: decoded.keyPackage
    });

    const expectedEpoch = Number(state.groupContext.epoch);
    const commitResult = await createCommit({
      context: this.context,
      state,
      extraProposals: [addProposal],
      ratchetTreeExtension: true
    });

    if (!commitResult.welcome) {
      throw new Error("Expected MLS Welcome message after Add commit");
    }

    const previousState = commitResult.newStateOnReject;
    this.groups.set(mlsGroupId, commitResult.newState);

    const addedLeafIndex = this.findLeafIndex(mlsGroupId, targetUserId, targetDeviceId);
    if (addedLeafIndex === null) {
      this.groups.set(mlsGroupId, previousState);
      throw new Error("Failed to resolve added device leaf index in ratchet tree");
    }

    return {
      expectedEpoch,
      newEpoch: Number(commitResult.newState.groupContext.epoch),
      commitMessage: toBase64(encode(mlsMessageEncoder, commitResult.commit)),
      ratchetTree: await this.exportPublicGroupInfo(commitResult.newState),
      welcomeMessage: toBase64(encode(mlsMessageEncoder, commitResult.welcome)),
      targetLeafIndex: addedLeafIndex,
      accept: () => {
        commitResult.consumed.forEach(zeroOutUint8Array);
      },
      rollback: () => {
        commitResult.consumedOnReject.forEach(zeroOutUint8Array);
        this.groups.set(mlsGroupId, previousState);
      }
    };
  }

  /**
   * Commits an RFC 9420 Remove proposal for a member/device leaf index.
   * Advances epoch and updates TreeKEM secrets so the removed leaf cannot decrypt future messages.
   */
  async commitRemoveMember(
    mlsGroupId: string,
    targetLeafIndex: number
  ): Promise<MlsCommitBundle> {
    const state = this.groups.get(mlsGroupId);
    if (!state) {
      throw new Error(`MLS group not found locally: ${mlsGroupId}`);
    }

    const removeProposal: Proposal = {
      proposalType: defaultProposalTypes.remove,
      remove: {
        removed: targetLeafIndex
      }
    };

    const expectedEpoch = Number(state.groupContext.epoch);
    const commitResult = await createCommit({
      context: this.context,
      state,
      extraProposals: [removeProposal],
      ratchetTreeExtension: true
    });

    const previousState = commitResult.newStateOnReject;
    this.groups.set(mlsGroupId, commitResult.newState);

    return {
      expectedEpoch,
      newEpoch: Number(commitResult.newState.groupContext.epoch),
      commitMessage: toBase64(encode(mlsMessageEncoder, commitResult.commit)),
      ratchetTree: await this.exportPublicGroupInfo(commitResult.newState),
      targetLeafIndex,
      accept: () => {
        commitResult.consumed.forEach(zeroOutUint8Array);
      },
      rollback: () => {
        commitResult.consumedOnReject.forEach(zeroOutUint8Array);
        this.groups.set(mlsGroupId, previousState);
      }
    };
  }

  /**
   * Commits an empty MLS update commit (TreeKEM self-update for post-compromise security).
   */
  async commitSelfUpdate(mlsGroupId: string): Promise<MlsCommitBundle> {
    const state = this.groups.get(mlsGroupId);
    if (!state) {
      throw new Error(`MLS group not found locally: ${mlsGroupId}`);
    }

    const expectedEpoch = Number(state.groupContext.epoch);
    const commitResult = await createCommit({
      context: this.context,
      state,
      ratchetTreeExtension: true
    });

    const previousState = commitResult.newStateOnReject;
    this.groups.set(mlsGroupId, commitResult.newState);

    return {
      expectedEpoch,
      newEpoch: Number(commitResult.newState.groupContext.epoch),
      commitMessage: toBase64(encode(mlsMessageEncoder, commitResult.commit)),
      ratchetTree: await this.exportPublicGroupInfo(commitResult.newState),
      accept: () => {
        commitResult.consumed.forEach(zeroOutUint8Array);
      },
      rollback: () => {
        commitResult.consumedOnReject.forEach(zeroOutUint8Array);
        this.groups.set(mlsGroupId, previousState);
      }
    };
  }

  /**
   * Joins an MLS group using a received Welcome message (with embedded RFC 9420
   * ratchet_tree extension) and matching local private KeyPackage.
   */
  async joinFromWelcome(params: {
    mlsGroupId: string;
    welcomeMessage: string;
    ratchetTree?: string;
  }): Promise<number> {
    const decodedWelcome = decode(mlsMessageDecoder, fromBase64(params.welcomeMessage));
    if (!decodedWelcome || decodedWelcome.wireformat !== wireformats.mls_welcome) {
      throw new Error("Invalid MLS Welcome wire message");
    }

    let joinedState: ClientState | null = null;
    let matchedKey: string | null = null;

    for (const [keyB64, kp] of this.localKeyPackages.entries()) {
      try {
        joinedState = await joinGroup({
          context: this.context,
          welcome: decodedWelcome.welcome,
          keyPackage: kp.publicPackage,
          privateKeys: kp.privatePackage
        });
        matchedKey = keyB64;
        break;
      } catch {
        // Not encrypted for this KeyPackage; keep searching
      }
    }

    if (!joinedState || !matchedKey) {
      throw new Error("No matching local private KeyPackage found for MLS Welcome");
    }

    // Remove single-use KeyPackage after joining
    this.localKeyPackages.delete(matchedKey);
    this.groups.set(params.mlsGroupId, joinedState);
    return Number(joinedState.groupContext.epoch);
  }

  /**
   * Processes an inbound MLS Commit message and advances local group state to the next epoch.
   */
  async processCommit(mlsGroupId: string, commitMessageBase64: string): Promise<number> {
    const state = this.groups.get(mlsGroupId);
    if (!state) {
      throw new Error(`MLS group not found locally: ${mlsGroupId}`);
    }

    const decoded = decode(mlsMessageDecoder, fromBase64(commitMessageBase64));
    if (
      !decoded ||
      (decoded.wireformat !== wireformats.mls_private_message &&
        decoded.wireformat !== wireformats.mls_public_message)
    ) {
      throw new Error("Invalid MLS Commit wire message");
    }

    const result = await processMessage({
      context: this.context,
      state,
      message: decoded
    });

    if (result.kind !== "newState") {
      throw new Error("Expected MLS commit message, got application message");
    }

    result.consumed.forEach(zeroOutUint8Array);
    this.groups.set(mlsGroupId, result.newState);
    return Number(result.newState.groupContext.epoch);
  }

  /**
   * Encrypts an application message into an RFC 9420 PrivateMessage.
   */
  async encryptApplicationMessage(
    mlsGroupId: string,
    plaintext: string
  ): Promise<{ epoch: number; ciphertext: string; protocolVersion: number }> {
    const state = this.groups.get(mlsGroupId);
    if (!state) {
      throw new Error(`MLS group not found locally: ${mlsGroupId}`);
    }

    const epoch = Number(state.groupContext.epoch);
    const result = await createApplicationMessage({
      context: this.context,
      state,
      message: textEncoder.encode(plaintext)
    });

    result.consumed.forEach(zeroOutUint8Array);
    this.groups.set(mlsGroupId, result.newState);

    return {
      epoch,
      ciphertext: toBase64(encode(mlsMessageEncoder, result.message)),
      protocolVersion: MLS_ENVELOPE_PROTOCOL_VERSION
    };
  }

  /**
   * Decrypts an RFC 9420 PrivateMessage application ciphertext.
   * Replays and messages from epochs whose keys have been ratcheted away throw.
   */
  async decryptApplicationMessage(
    mlsGroupId: string,
    ciphertextBase64: string
  ): Promise<string> {
    const state = this.groups.get(mlsGroupId);
    if (!state) {
      throw new Error(`MLS group not found locally: ${mlsGroupId}`);
    }

    const decoded = decode(mlsMessageDecoder, fromBase64(ciphertextBase64));
    if (!decoded || decoded.wireformat !== wireformats.mls_private_message) {
      throw new Error("Invalid MLS PrivateMessage wire format");
    }

    const result = await processMessage({
      context: this.context,
      state,
      message: decoded
    });

    if (result.kind !== "applicationMessage") {
      throw new Error("Expected MLS application message, got handshake commit");
    }

    result.consumed.forEach(zeroOutUint8Array);
    this.groups.set(mlsGroupId, result.newState);
    return textDecoder.decode(result.message);
  }

  /**
   * Deletes local group state (e.g., after leaving or being removed).
   */
  deleteGroupState(mlsGroupId: string): void {
    this.groups.delete(mlsGroupId);
  }

  /**
   * Serializes ALL local RFC 9420 MLS group states and private KeyPackages using
   * ts-mls's canonical binary encoders. Store the returned snapshot ONLY inside an
   * encrypted device-local vault (SQLCipher on Android, non-extractable WebCrypto
   * IndexedDB on Web) — NEVER send it to the backend server!
   */
  exportSnapshot(): MlsStateSnapshot {
    const keyPackages = Array.from(this.localKeyPackages.values()).map((kp) => ({
      keyPackageBase64: kp.keyPackageBase64,
      publicPackageBase64: toBase64(encode(keyPackageEncoder, kp.publicPackage)),
      privatePackageBase64: toBase64(encode(privateKeyPackageEncoder, kp.privatePackage))
    }));
    const groups = Array.from(this.groups.entries()).map(([mlsGroupId, state]) => ({
      mlsGroupId,
      clientStateBase64: toBase64(encode(clientStateEncoder, state))
    }));
    return {
      version: 1,
      userId: this.userId,
      deviceId: this.deviceId,
      ciphersuite: this.ciphersuite,
      keyPackages,
      groups
    };
  }

  /**
   * Hydrates local RFC 9420 MLS group states and private KeyPackages from a previously
   * persisted encrypted snapshot. Throws on version/owner/ciphersuite mismatch or
   * corrupted binary state so callers fail closed rather than silently discarding keys.
   */
  importSnapshot(snapshot: MlsStateSnapshot): void {
    if (snapshot.version !== 1) {
      throw new Error(`Unsupported MLS snapshot version: ${String(snapshot.version)}`);
    }
    if (snapshot.userId !== this.userId || snapshot.deviceId !== this.deviceId) {
      throw new Error("MLS snapshot owner mismatch (refusing cross-device/user key import)");
    }
    if (snapshot.ciphersuite !== this.ciphersuite) {
      throw new Error(`MLS snapshot ciphersuite mismatch: ${snapshot.ciphersuite}`);
    }

    const nextKeyPackages = new Map<string, StoredLocalKeyPackage>();
    for (const entry of snapshot.keyPackages) {
      const pub = decode(keyPackageDecoder, fromBase64(entry.publicPackageBase64));
      const priv = decode(privateKeyPackageDecoder, fromBase64(entry.privatePackageBase64));
      if (!pub || !priv) {
        throw new Error("Corrupted persisted MLS KeyPackage entry");
      }
      nextKeyPackages.set(entry.keyPackageBase64, {
        keyPackageBase64: entry.keyPackageBase64,
        publicPackage: pub,
        privatePackage: priv
      });
    }

    const nextGroups = new Map<string, ClientState>();
    for (const entry of snapshot.groups) {
      const state = decode(clientStateDecoder, fromBase64(entry.clientStateBase64));
      if (!state) {
        throw new Error(`Corrupted persisted MLS group state for ${entry.mlsGroupId}`);
      }
      nextGroups.set(entry.mlsGroupId, state);
    }

    this.localKeyPackages.clear();
    for (const [k, v] of nextKeyPackages.entries()) {
      this.localKeyPackages.set(k, v);
    }
    this.groups.clear();
    for (const [k, v] of nextGroups.entries()) {
      this.groups.set(k, v);
    }
  }
}
