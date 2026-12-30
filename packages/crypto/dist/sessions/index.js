import { ProtocolAddress, createSignalProtocolClient } from "@open-e2ee/signal-protocol-sdk/client";
import { generateEcOneTimePreKeys, generateEcSignedPreKey, generateKemOneTimePreKeys, generateKyberLastResortPreKey, generateRegistrationId } from "@open-e2ee/signal-protocol-sdk/keys";
import { InMemorySignalProtocolStore } from "@open-e2ee/signal-protocol-sdk/local/store";
import { SIGNAL_ENVELOPE_PROTOCOL_VERSION } from "@narayan-chat/shared";
import { IdentityChangedError, InvalidKeyBundleError, computeCompositeSafetyNumber, getPublicIdentityFromKeyPair, toCompositeIdentityDTO, toCompositeIdentityV1, verifyRemotePreKeyBundle } from "../identity/index.js";
export function toSdkPreKeyBundle(dto) {
    return {
        registrationId: dto.registrationId,
        deviceId: dto.signalDeviceId,
        identity: toCompositeIdentityV1(dto.identity),
        ecSignedPreKey: {
            keyId: dto.ecSignedPreKey.keyId,
            publicKey: dto.ecSignedPreKey.publicKey,
            signature: dto.ecSignedPreKey.signature
        },
        ecOneTimePreKey: dto.ecOneTimePreKey
            ? {
                keyId: dto.ecOneTimePreKey.keyId,
                publicKey: dto.ecOneTimePreKey.publicKey
            }
            : null,
        kemLastResortPreKey: dto.kemLastResortPreKey
            ? {
                keyId: dto.kemLastResortPreKey.keyId,
                publicKey: dto.kemLastResortPreKey.publicKey,
                signature: dto.kemLastResortPreKey.signature
            }
            : null,
        kemOneTimePreKey: dto.kemOneTimePreKey
            ? {
                keyId: dto.kemOneTimePreKey.keyId,
                publicKey: dto.kemOneTimePreKey.publicKey,
                signature: dto.kemOneTimePreKey.signature
            }
            : null
    };
}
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
export class NarayanE2EEClient {
    userId;
    deviceId;
    signalDeviceId;
    platform;
    storage;
    client;
    nextEcSignedPreKeyId = 1;
    nextKemLastResortPreKeyId = 1;
    nextEcOneTimePreKeyId = 1;
    nextKemOneTimePreKeyId = 1;
    constructor(options, storage, client) {
        this.userId = options.userId;
        this.deviceId = options.deviceId;
        this.signalDeviceId = options.signalDeviceId;
        this.platform = options.platform ?? "node";
        this.storage = storage;
        this.client = client;
    }
    static async create(options) {
        const storage = options.storage ?? new InMemorySignalProtocolStore();
        const client = await createSignalProtocolClient({
            identity: {
                userId: options.userId,
                deviceId: options.signalDeviceId
            },
            adapters: { storage },
            protocol: {
                postQuantum: "required",
                braid: "required"
            }
        });
        return new NarayanE2EEClient(options, storage, client);
    }
    async getPublicIdentity() {
        const identityKey = await this.storage.getIdentityKey("aci");
        if (!identityKey) {
            throw new Error("Local identity key not initialized");
        }
        return toCompositeIdentityDTO(getPublicIdentityFromKeyPair(identityKey));
    }
    async getRegistrationId() {
        return await this.storage.getLocalRegistrationId("aci");
    }
    /**
     * Exports the public key registration payload for POST /api/v1/keys/register.
     * Private keys are kept strictly inside this device's local store.
     */
    async buildRegistrationPayload(options) {
        const ecCount = options?.ecOneTimePreKeyCount ?? 10;
        const kemCount = options?.kemOneTimePreKeyCount ?? 10;
        const identityKey = await this.storage.getIdentityKey("aci");
        if (!identityKey) {
            throw new Error("Local identity key not initialized");
        }
        let registrationId = await this.storage.getLocalRegistrationId("aci");
        if (!Number.isInteger(registrationId) || registrationId < 1 || registrationId > 16383) {
            registrationId = await generateRegistrationId();
            await this.storage.setLocalRegistrationId(registrationId, "aci");
        }
        let ecSignedPreKey = await this.storage.getEcSignedPreKey(undefined, "aci");
        if (!ecSignedPreKey || ecSignedPreKey.keyId <= 0) {
            ecSignedPreKey = await generateEcSignedPreKey(identityKey, this.nextEcSignedPreKeyId++);
            await this.storage.storeEcSignedPreKey(ecSignedPreKey, "aci");
        }
        else {
            this.nextEcSignedPreKeyId = Math.max(this.nextEcSignedPreKeyId, ecSignedPreKey.keyId + 1);
        }
        let kemLastResortPreKey = await this.storage.getKyberPreKey("aci");
        if (!kemLastResortPreKey || kemLastResortPreKey.keyId <= 0) {
            kemLastResortPreKey = await generateKyberLastResortPreKey(identityKey, this.nextKemLastResortPreKeyId++);
            await this.storage.storeKyberPreKey(kemLastResortPreKey, "aci");
        }
        else {
            this.nextKemLastResortPreKeyId = Math.max(this.nextKemLastResortPreKeyId, kemLastResortPreKey.keyId + 1);
        }
        const ecOneTimePreKeys = ecCount > 0 ? await generateEcOneTimePreKeys(ecCount, this.nextEcOneTimePreKeyId) : [];
        this.nextEcOneTimePreKeyId += ecOneTimePreKeys.length;
        if (ecOneTimePreKeys.length > 0) {
            await this.storage.storeEcOneTimePreKeys(ecOneTimePreKeys, "aci");
        }
        const kemOneTimePreKeys = kemCount > 0
            ? await generateKemOneTimePreKeys(identityKey, kemCount, this.nextKemOneTimePreKeyId)
            : [];
        this.nextKemOneTimePreKeyId += kemOneTimePreKeys.length;
        if (kemOneTimePreKeys.length > 0) {
            await this.storage.storeKemOneTimePreKeys(kemOneTimePreKeys, "aci");
        }
        return {
            signalDeviceId: this.signalDeviceId,
            registrationId,
            identity: toCompositeIdentityDTO(getPublicIdentityFromKeyPair(identityKey)),
            ecSignedPreKey: {
                keyId: ecSignedPreKey.keyId,
                publicKey: ecSignedPreKey.publicKey,
                signature: ecSignedPreKey.signature
            },
            kemLastResortPreKey: {
                keyId: kemLastResortPreKey.keyId,
                publicKey: kemLastResortPreKey.publicKey,
                signature: kemLastResortPreKey.signature
            },
            ecOneTimePreKeys: ecOneTimePreKeys.map((pk) => ({
                keyId: pk.keyId,
                publicKey: pk.publicKey
            })),
            kemOneTimePreKeys: kemOneTimePreKeys.map((pk) => ({
                keyId: pk.keyId,
                publicKey: pk.publicKey,
                signature: pk.signature
            }))
        };
    }
    /**
     * Verifies signatures and TOFU identity state before establishing a PQXDH session.
     * Fails closed with IdentityChangedError when a previously pinned identity changes.
     */
    async establishSession(bundle) {
        const valid = await verifyRemotePreKeyBundle(bundle);
        if (!valid) {
            throw new InvalidKeyBundleError("Remote prekey bundle signature verification failed");
        }
        const remoteAddress = ProtocolAddress.create(bundle.userId, bundle.signalDeviceId);
        const existingRecord = await this.storage.getContactIdentity(remoteAddress, "aci");
        if (existingRecord) {
            const existingDto = toCompositeIdentityDTO(existingRecord.identity);
            const identityMatches = existingDto.x25519PublicKey === bundle.identity.x25519PublicKey &&
                existingDto.ed25519PublicKey === bundle.identity.ed25519PublicKey;
            if (!identityMatches) {
                throw new IdentityChangedError(bundle.userId, bundle.signalDeviceId, existingDto, bundle.identity);
            }
        }
        await this.client.establishSession(remoteAddress, toSdkPreKeyBundle(bundle), "aci");
    }
    async hasSession(remoteUserId, remoteSignalDeviceId) {
        const remoteAddress = ProtocolAddress.create(remoteUserId, remoteSignalDeviceId);
        return await this.client.hasSession(remoteAddress);
    }
    async resetSession(remoteUserId, remoteSignalDeviceId) {
        const remoteAddress = ProtocolAddress.create(remoteUserId, remoteSignalDeviceId);
        await this.client.deleteSession(remoteAddress);
    }
    async encryptText(remoteUserId, remoteSignalDeviceId, plaintext) {
        const remoteAddress = ProtocolAddress.create(remoteUserId, remoteSignalDeviceId);
        const ciphertext = await this.client.encryptMessage(remoteAddress, plaintext);
        return {
            protocolVersion: SIGNAL_ENVELOPE_PROTOCOL_VERSION,
            ciphertext
        };
    }
    async decryptText(senderUserId, senderSignalDeviceId, envelope) {
        const remoteAddress = ProtocolAddress.create(senderUserId, senderSignalDeviceId);
        return await this.client.decryptMessage(remoteAddress, envelope.ciphertext);
    }
    async getSafetyNumber(remoteUserId, remoteIdentity) {
        const localIdentity = await this.getPublicIdentity();
        return computeCompositeSafetyNumber(localIdentity, remoteIdentity, this.userId, remoteUserId);
    }
    async verifyContactIdentity(remoteUserId, remoteSignalDeviceId, identity) {
        const remoteAddress = ProtocolAddress.create(remoteUserId, remoteSignalDeviceId);
        await this.storage.verifyContactIdentity(remoteAddress, toCompositeIdentityV1(identity), "aci");
    }
    /**
     * Explicitly accepts a verified contact's rotated identity and clears stale sessions.
     */
    async acceptIdentityRotation(remoteUserId, remoteSignalDeviceId, identity) {
        const remoteAddress = ProtocolAddress.create(remoteUserId, remoteSignalDeviceId);
        await this.storage.acceptContactIdentityRotationAndDeleteSessions(remoteAddress, toCompositeIdentityV1(identity), "aci");
    }
    /**
     * Generates fresh EC and ML-KEM-1024 signed prekeys, persists private halves locally,
     * and returns ONLY public payloads for POST /api/v1/keys/signed-prekey/rotate.
     */
    async rotateSignedPreKeys() {
        const identityKey = await this.storage.getIdentityKey("aci");
        if (!identityKey) {
            throw new Error("Local identity key not initialized");
        }
        const ecSignedPreKey = await generateEcSignedPreKey(identityKey, this.nextEcSignedPreKeyId++);
        await this.storage.storeEcSignedPreKey(ecSignedPreKey, "aci");
        const kemLastResortPreKey = await generateKyberLastResortPreKey(identityKey, this.nextKemLastResortPreKeyId++);
        await this.storage.storeKyberPreKey(kemLastResortPreKey, "aci");
        return {
            ecSignedPreKey: {
                keyId: ecSignedPreKey.keyId,
                publicKey: ecSignedPreKey.publicKey,
                signature: ecSignedPreKey.signature
            },
            kemLastResortPreKey: {
                keyId: kemLastResortPreKey.keyId,
                publicKey: kemLastResortPreKey.publicKey,
                signature: kemLastResortPreKey.signature
            }
        };
    }
    /**
     * Generates fresh EC and KEM one-time prekeys, stores private halves locally,
     * and returns ONLY public payloads for POST /api/v1/keys/prekeys.
     */
    async generateMoreOneTimePreKeys(options) {
        const ecCount = options?.ecCount ?? 10;
        const kemCount = options?.kemCount ?? 10;
        const identityKey = await this.storage.getIdentityKey("aci");
        if (!identityKey) {
            throw new Error("Local identity key not initialized");
        }
        const ecOneTimePreKeys = ecCount > 0 ? await generateEcOneTimePreKeys(ecCount, this.nextEcOneTimePreKeyId) : [];
        this.nextEcOneTimePreKeyId += ecOneTimePreKeys.length;
        if (ecOneTimePreKeys.length > 0) {
            await this.storage.storeEcOneTimePreKeys(ecOneTimePreKeys, "aci");
        }
        const kemOneTimePreKeys = kemCount > 0
            ? await generateKemOneTimePreKeys(identityKey, kemCount, this.nextKemOneTimePreKeyId)
            : [];
        this.nextKemOneTimePreKeyId += kemOneTimePreKeys.length;
        if (kemOneTimePreKeys.length > 0) {
            await this.storage.storeKemOneTimePreKeys(kemOneTimePreKeys, "aci");
        }
        return {
            ecOneTimePreKeys: ecOneTimePreKeys.map((pk) => ({
                keyId: pk.keyId,
                publicKey: pk.publicKey
            })),
            kemOneTimePreKeys: kemOneTimePreKeys.map((pk) => ({
                keyId: pk.keyId,
                publicKey: pk.publicKey,
                signature: pk.signature
            }))
        };
    }
}
//# sourceMappingURL=index.js.map