import { type AuthenticationService } from "ts-mls";
import type { CiphertextEnvelope } from "../encryption/index.js";
export interface GroupCipher {
    createGroupState(groupId: string): Promise<void>;
    addMember(groupId: string, userId: string, keyPackage: string): Promise<void>;
    removeMember(groupId: string, userId: string): Promise<void>;
    encryptGroupMessage(groupId: string, plaintext: Uint8Array): Promise<CiphertextEnvelope>;
    decryptGroupMessage(groupId: string, envelope: CiphertextEnvelope): Promise<Uint8Array>;
}
export type MlsWireFormatName = "mls_public_message" | "mls_private_message" | "mls_welcome" | "mls_group_info" | "mls_key_package";
/**
 * RFC 9420 AuthenticationService for Narayan Chat.
 * Validates basic credentials carry a canonical "userId:deviceId" UTF-8 identity
 * and an Ed25519 signature public key (32 bytes).
 */
export declare function createNarayanMlsAuthService(): AuthenticationService;
/**
 * Public wire-format validator for server-side ingestion (inspects ONLY public MLS
 * framing — never holds or processes private keys).
 */
export declare function inspectMlsWireFormat(base64Payload: string): {
    valid: boolean;
    wireformat?: MlsWireFormatName;
};
/**
 * Validates that a base64 payload is a well-formed RFC 9420 GroupInfo message
 * carrying the public ratchet_tree extension.
 */
export declare function isValidEncodedRatchetTree(base64GroupInfo: string): boolean;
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
export declare class NarayanMlsClient {
    readonly userId: string;
    readonly deviceId: string;
    readonly credentialIdentity: string;
    readonly ciphersuite: string;
    readonly platform: "web" | "android" | "node";
    readonly providerKind: "default" | "noble";
    private readonly context;
    private readonly cipherSuiteImpl;
    private readonly localKeyPackages;
    private readonly groups;
    private constructor();
    static create(options: NarayanMlsClientOptions): Promise<NarayanMlsClient>;
    private buildCredential;
    private exportPublicGroupInfo;
    /**
     * Generates single-use RFC 9420 KeyPackages, keeping private keys strictly local
     * and returning ONLY base64-encoded public mls_key_package wire bytes.
     */
    generateKeyPackages(count?: number): Promise<string[]>;
    /**
     * Creates a new RFC 9420 MLS group at epoch 0 with this device at leaf index 0.
     */
    createGroup(mlsGroupId: string): Promise<{
        mlsGroupId: string;
        epoch: number;
        ratchetTree: string;
        ciphersuite: string;
    }>;
    getGroupEpoch(mlsGroupId: string): number;
    hasGroup(mlsGroupId: string): boolean;
    /**
     * Finds the RFC 9420 ratchet-tree leaf index for a given "userId:deviceId" credential.
     */
    findLeafIndex(mlsGroupId: string, userId: string, deviceId: string): number | null;
    /**
     * Commits an RFC 9420 Add proposal for a member device's claimed KeyPackage.
     */
    commitAddMember(mlsGroupId: string, keyPackageBase64: string, targetUserId: string, targetDeviceId: string): Promise<MlsCommitBundle>;
    /**
     * Commits an RFC 9420 Remove proposal for a member/device leaf index.
     * Advances epoch and updates TreeKEM secrets so the removed leaf cannot decrypt future messages.
     */
    commitRemoveMember(mlsGroupId: string, targetLeafIndex: number): Promise<MlsCommitBundle>;
    /**
     * Commits an empty MLS update commit (TreeKEM self-update for post-compromise security).
     */
    commitSelfUpdate(mlsGroupId: string): Promise<MlsCommitBundle>;
    /**
     * Joins an MLS group using a received Welcome message (with embedded RFC 9420
     * ratchet_tree extension) and matching local private KeyPackage.
     */
    joinFromWelcome(params: {
        mlsGroupId: string;
        welcomeMessage: string;
        ratchetTree?: string;
    }): Promise<number>;
    /**
     * Processes an inbound MLS Commit message and advances local group state to the next epoch.
     */
    processCommit(mlsGroupId: string, commitMessageBase64: string): Promise<number>;
    /**
     * Encrypts an application message into an RFC 9420 PrivateMessage.
     */
    encryptApplicationMessage(mlsGroupId: string, plaintext: string): Promise<{
        epoch: number;
        ciphertext: string;
        protocolVersion: number;
    }>;
    /**
     * Decrypts an RFC 9420 PrivateMessage application ciphertext.
     * Replays and messages from epochs whose keys have been ratcheted away throw.
     */
    decryptApplicationMessage(mlsGroupId: string, ciphertextBase64: string): Promise<string>;
    /**
     * Deletes local group state (e.g., after leaving or being removed).
     */
    deleteGroupState(mlsGroupId: string): void;
    /**
     * Serializes ALL local RFC 9420 MLS group states and private KeyPackages using
     * ts-mls's canonical binary encoders. Store the returned snapshot ONLY inside an
     * encrypted device-local vault (SQLCipher on Android, non-extractable WebCrypto
     * IndexedDB on Web) — NEVER send it to the backend server!
     */
    exportSnapshot(): MlsStateSnapshot;
    /**
     * Hydrates local RFC 9420 MLS group states and private KeyPackages from a previously
     * persisted encrypted snapshot. Throws on version/owner/ciphersuite mismatch or
     * corrupted binary state so callers fail closed rather than silently discarding keys.
     */
    importSnapshot(snapshot: MlsStateSnapshot): void;
}
//# sourceMappingURL=index.d.ts.map