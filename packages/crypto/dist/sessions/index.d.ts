import { type PreKeyBundle } from "@open-e2ee/signal-protocol-sdk/keys";
import { type SignalProtocolLocalStore } from "@open-e2ee/signal-protocol-sdk/local/store";
import { type ClaimedPreKeyBundleDTO, type CompositeIdentityPublicDTO, type RegisterKeysInput, type RotateSignedPreKeyInput, type UploadPreKeysInput } from "@narayan-chat/shared";
import { type SafetyNumber } from "../identity/index.js";
import type { CiphertextEnvelope } from "../encryption/index.js";
export interface SessionAddress {
    userId: string;
    deviceId: string;
}
export interface SessionManager {
    establishSession(recipient: SessionAddress, bundle: unknown): Promise<void>;
    hasSession(recipient: SessionAddress): Promise<boolean>;
    deleteSession(recipient: SessionAddress): Promise<void>;
}
export interface NarayanE2EEClientOptions {
    userId: string;
    deviceId: string;
    signalDeviceId: number;
    platform?: "web" | "android" | "node";
    storage?: SignalProtocolLocalStore;
}
export declare function toSdkPreKeyBundle(dto: ClaimedPreKeyBundleDTO): PreKeyBundle;
/**
 * Platform-neutral Narayan Chat 1:1 E2EE client powered by @open-e2ee/signal-protocol-sdk
 * (PQXDH + Double Ratchet + ML-KEM-1024 Braid).
 *
 * SECURITY: Private identity keys, signed prekeys, one-time prekeys, and session states
 * remain exclusively inside the supplied device-local SignalProtocolLocalStore.
 * Only public key material is returned for upload to /api/v1/keys/*.
 *
 * AUDIT NOTE: @open-e2ee/signal-protocol-sdk uses @noble/* audited primitives and
 * continuous adversarial AI reviews; it has not undergone an independent third-party
 * firm cryptographic audit. See docs/crypto-evaluation.md.
 */
export declare class NarayanE2EEClient {
    readonly userId: string;
    readonly deviceId: string;
    readonly signalDeviceId: number;
    readonly platform: "web" | "android" | "node";
    private readonly storage;
    private readonly client;
    private nextEcSignedPreKeyId;
    private nextKemLastResortPreKeyId;
    private nextEcOneTimePreKeyId;
    private nextKemOneTimePreKeyId;
    private constructor();
    static create(options: NarayanE2EEClientOptions): Promise<NarayanE2EEClient>;
    getPublicIdentity(): Promise<CompositeIdentityPublicDTO>;
    getRegistrationId(): Promise<number>;
    /**
     * Exports the public key registration payload for POST /api/v1/keys/register.
     * Private keys are kept strictly inside this device's local store.
     */
    buildRegistrationPayload(options?: {
        ecOneTimePreKeyCount?: number;
        kemOneTimePreKeyCount?: number;
    }): Promise<RegisterKeysInput>;
    /**
     * Verifies signatures and TOFU identity state before establishing a PQXDH session.
     * Fails closed with IdentityChangedError when a previously pinned identity changes.
     */
    establishSession(bundle: ClaimedPreKeyBundleDTO): Promise<void>;
    hasSession(remoteUserId: string, remoteSignalDeviceId: number): Promise<boolean>;
    resetSession(remoteUserId: string, remoteSignalDeviceId: number): Promise<void>;
    encryptText(remoteUserId: string, remoteSignalDeviceId: number, plaintext: string): Promise<CiphertextEnvelope>;
    decryptText(senderUserId: string, senderSignalDeviceId: number, envelope: CiphertextEnvelope): Promise<string>;
    getSafetyNumber(remoteUserId: string, remoteIdentity: CompositeIdentityPublicDTO): Promise<SafetyNumber>;
    verifyContactIdentity(remoteUserId: string, remoteSignalDeviceId: number, identity: CompositeIdentityPublicDTO): Promise<void>;
    /**
     * Explicitly accepts a verified contact's rotated identity and clears stale sessions.
     */
    acceptIdentityRotation(remoteUserId: string, remoteSignalDeviceId: number, identity: CompositeIdentityPublicDTO): Promise<void>;
    /**
     * Generates fresh EC and ML-KEM-1024 signed prekeys, persists private halves locally,
     * and returns ONLY public payloads for POST /api/v1/keys/signed-prekey/rotate.
     */
    rotateSignedPreKeys(): Promise<RotateSignedPreKeyInput>;
    /**
     * Generates fresh EC and KEM one-time prekeys, stores private halves locally,
     * and returns ONLY public payloads for POST /api/v1/keys/prekeys.
     */
    generateMoreOneTimePreKeys(options?: {
        ecCount?: number;
        kemCount?: number;
    }): Promise<UploadPreKeysInput>;
}
//# sourceMappingURL=index.d.ts.map