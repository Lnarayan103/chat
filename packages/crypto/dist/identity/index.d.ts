import { type CompositeIdentityV1, type IdentityKeyPair } from "@open-e2ee/signal-protocol-sdk/keys";
import { compareSafetyNumbers, type SafetyNumber } from "@open-e2ee/signal-protocol-sdk/safety";
import type { ClaimedPreKeyBundleDTO, CompositeIdentityPublicDTO, SignedEcPreKeyPublicDTO, SignedKemPreKeyPublicDTO } from "@narayan-chat/shared";
export interface IdentityKeyBundle {
    registrationId: number;
    identityPublicKey: string;
    signedPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
    };
    oneTimePreKeys: Array<{
        keyId: number;
        publicKey: string;
    }>;
}
export interface IdentityProvider {
    generateIdentityBundle(): Promise<IdentityKeyBundle>;
    getPublicIdentityKey(): Promise<string>;
}
export declare class IdentityChangedError extends Error {
    readonly userId: string;
    readonly signalDeviceId: number;
    readonly expectedIdentity: CompositeIdentityPublicDTO;
    readonly receivedIdentity: CompositeIdentityPublicDTO;
    constructor(userId: string, signalDeviceId: number, expectedIdentity: CompositeIdentityPublicDTO, receivedIdentity: CompositeIdentityPublicDTO);
}
export declare class InvalidKeyBundleError extends Error {
    constructor(message: string);
}
export declare function toCompositeIdentityV1(dto: CompositeIdentityPublicDTO): CompositeIdentityV1;
export declare function toCompositeIdentityDTO(identity: CompositeIdentityV1): CompositeIdentityPublicDTO;
export declare function getPublicIdentityFromKeyPair(keyPair: IdentityKeyPair): CompositeIdentityV1;
export declare function computeIdentityCommitmentHex(dto: CompositeIdentityPublicDTO): string;
export declare function verifySignedEcPreKey(identity: CompositeIdentityPublicDTO, signedPreKey: SignedEcPreKeyPublicDTO): Promise<boolean>;
export declare function verifySignedKemPreKey(identity: CompositeIdentityPublicDTO, kemPreKey: SignedKemPreKeyPublicDTO): Promise<boolean>;
export declare function verifyRemotePreKeyBundle(bundle: Pick<ClaimedPreKeyBundleDTO, "identity" | "ecSignedPreKey" | "kemLastResortPreKey" | "kemOneTimePreKey">): Promise<boolean>;
export declare function computeCompositeSafetyNumber(localIdentity: CompositeIdentityPublicDTO, remoteIdentity: CompositeIdentityPublicDTO, localUserId: string, remoteUserId: string): SafetyNumber;
export { compareSafetyNumbers, type SafetyNumber };
//# sourceMappingURL=index.d.ts.map