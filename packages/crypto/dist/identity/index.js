import { PREKEY_ALGORITHM_X25519, createCompositeIdentityV1, deriveIdentityCommitment, verifyMlKem1024PreKey, verifyPreKeySignature } from "@open-e2ee/signal-protocol-sdk/keys";
import { base64ToBytes, bytesToHex } from "@open-e2ee/signal-protocol-sdk/encoding";
import { generateCompositeSafetyNumber, compareSafetyNumbers } from "@open-e2ee/signal-protocol-sdk/safety";
export class IdentityChangedError extends Error {
    userId;
    signalDeviceId;
    expectedIdentity;
    receivedIdentity;
    constructor(userId, signalDeviceId, expectedIdentity, receivedIdentity) {
        super(`Identity key changed for ${userId}:${signalDeviceId}. Verify the safety number before continuing.`);
        this.name = "IdentityChangedError";
        this.userId = userId;
        this.signalDeviceId = signalDeviceId;
        this.expectedIdentity = expectedIdentity;
        this.receivedIdentity = receivedIdentity;
    }
}
export class InvalidKeyBundleError extends Error {
    constructor(message) {
        super(message);
        this.name = "InvalidKeyBundleError";
    }
}
export function toCompositeIdentityV1(dto) {
    return {
        version: 1,
        x25519PublicKey: dto.x25519PublicKey,
        ed25519PublicKey: dto.ed25519PublicKey
    };
}
export function toCompositeIdentityDTO(identity) {
    return {
        version: 1,
        x25519PublicKey: identity.x25519PublicKey,
        ed25519PublicKey: identity.ed25519PublicKey
    };
}
export function getPublicIdentityFromKeyPair(keyPair) {
    return createCompositeIdentityV1(keyPair);
}
export function computeIdentityCommitmentHex(dto) {
    const bytes = deriveIdentityCommitment(toCompositeIdentityV1(dto));
    return bytesToHex(bytes);
}
export async function verifySignedEcPreKey(identity, signedPreKey) {
    try {
        const publicKeyBytes = base64ToBytes(signedPreKey.publicKey);
        if (publicKeyBytes.length !== 32) {
            return false;
        }
        const signatureBytes = base64ToBytes(signedPreKey.signature);
        if (signatureBytes.length !== 64) {
            return false;
        }
        return await verifyPreKeySignature(toCompositeIdentityV1(identity), PREKEY_ALGORITHM_X25519, signedPreKey.keyId, publicKeyBytes, signedPreKey.signature);
    }
    catch {
        return false;
    }
}
export async function verifySignedKemPreKey(identity, kemPreKey) {
    try {
        const publicKeyBytes = base64ToBytes(kemPreKey.publicKey);
        // Tagged ML-KEM-1024 public key: 1-byte algorithm tag (0x0A) + 1568 bytes
        if (publicKeyBytes.length !== 1569 || publicKeyBytes[0] !== 0x0a) {
            return false;
        }
        const signatureBytes = base64ToBytes(kemPreKey.signature);
        if (signatureBytes.length !== 64) {
            return false;
        }
        return await verifyMlKem1024PreKey(toCompositeIdentityV1(identity), kemPreKey.keyId, publicKeyBytes, kemPreKey.signature);
    }
    catch {
        return false;
    }
}
export async function verifyRemotePreKeyBundle(bundle) {
    const ecOk = await verifySignedEcPreKey(bundle.identity, bundle.ecSignedPreKey);
    if (!ecOk) {
        return false;
    }
    if (bundle.kemLastResortPreKey) {
        const lrOk = await verifySignedKemPreKey(bundle.identity, bundle.kemLastResortPreKey);
        if (!lrOk) {
            return false;
        }
    }
    if (bundle.kemOneTimePreKey) {
        const otpOk = await verifySignedKemPreKey(bundle.identity, bundle.kemOneTimePreKey);
        if (!otpOk) {
            return false;
        }
    }
    if (!bundle.kemLastResortPreKey && !bundle.kemOneTimePreKey) {
        return false;
    }
    return true;
}
export function computeCompositeSafetyNumber(localIdentity, remoteIdentity, localUserId, remoteUserId) {
    return generateCompositeSafetyNumber(toCompositeIdentityV1(localIdentity), toCompositeIdentityV1(remoteIdentity), localUserId, remoteUserId, "aci");
}
export { compareSafetyNumbers };
//# sourceMappingURL=index.js.map