import {
  PREKEY_ALGORITHM_X25519,
  createCompositeIdentityV1,
  deriveIdentityCommitment,
  verifyMlKem1024PreKey,
  verifyPreKeySignature,
  type CompositeIdentityV1,
  type IdentityKeyPair,
  type PublicKey,
  type Signature
} from "@open-e2ee/signal-protocol-sdk/keys";
import { base64ToBytes, bytesToHex } from "@open-e2ee/signal-protocol-sdk/encoding";
import {
  generateCompositeSafetyNumber,
  compareSafetyNumbers,
  type SafetyNumber
} from "@open-e2ee/signal-protocol-sdk/safety";
import type {
  ClaimedPreKeyBundleDTO,
  CompositeIdentityPublicDTO,
  SignedEcPreKeyPublicDTO,
  SignedKemPreKeyPublicDTO
} from "@narayan-chat/shared";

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

export class IdentityChangedError extends Error {
  public readonly userId: string;
  public readonly signalDeviceId: number;
  public readonly expectedIdentity: CompositeIdentityPublicDTO;
  public readonly receivedIdentity: CompositeIdentityPublicDTO;

  constructor(
    userId: string,
    signalDeviceId: number,
    expectedIdentity: CompositeIdentityPublicDTO,
    receivedIdentity: CompositeIdentityPublicDTO
  ) {
    super(
      `Identity key changed for ${userId}:${signalDeviceId}. Verify the safety number before continuing.`
    );
    this.name = "IdentityChangedError";
    this.userId = userId;
    this.signalDeviceId = signalDeviceId;
    this.expectedIdentity = expectedIdentity;
    this.receivedIdentity = receivedIdentity;
  }
}

export class InvalidKeyBundleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidKeyBundleError";
  }
}

export function toCompositeIdentityV1(dto: CompositeIdentityPublicDTO): CompositeIdentityV1 {
  return {
    version: 1,
    x25519PublicKey: dto.x25519PublicKey as PublicKey,
    ed25519PublicKey: dto.ed25519PublicKey as PublicKey
  };
}

export function toCompositeIdentityDTO(identity: CompositeIdentityV1): CompositeIdentityPublicDTO {
  return {
    version: 1,
    x25519PublicKey: identity.x25519PublicKey,
    ed25519PublicKey: identity.ed25519PublicKey
  };
}

export function getPublicIdentityFromKeyPair(keyPair: IdentityKeyPair): CompositeIdentityV1 {
  return createCompositeIdentityV1(keyPair);
}

export function computeIdentityCommitmentHex(dto: CompositeIdentityPublicDTO): string {
  const bytes = deriveIdentityCommitment(toCompositeIdentityV1(dto));
  return bytesToHex(bytes);
}

type SdkBase64 = Parameters<typeof base64ToBytes>[0];

export async function verifySignedEcPreKey(
  identity: CompositeIdentityPublicDTO,
  signedPreKey: SignedEcPreKeyPublicDTO
): Promise<boolean> {
  try {
    const publicKeyBytes = base64ToBytes(signedPreKey.publicKey as SdkBase64);
    if (publicKeyBytes.length !== 32) {
      return false;
    }
    const signatureBytes = base64ToBytes(signedPreKey.signature as SdkBase64);
    if (signatureBytes.length !== 64) {
      return false;
    }
    return await verifyPreKeySignature(
      toCompositeIdentityV1(identity),
      PREKEY_ALGORITHM_X25519,
      signedPreKey.keyId,
      publicKeyBytes,
      signedPreKey.signature as Signature
    );
  } catch {
    return false;
  }
}

export async function verifySignedKemPreKey(
  identity: CompositeIdentityPublicDTO,
  kemPreKey: SignedKemPreKeyPublicDTO
): Promise<boolean> {
  try {
    const publicKeyBytes = base64ToBytes(kemPreKey.publicKey as SdkBase64);
    // Tagged ML-KEM-1024 public key: 1-byte algorithm tag (0x0A) + 1568 bytes
    if (publicKeyBytes.length !== 1569 || publicKeyBytes[0] !== 0x0a) {
      return false;
    }
    const signatureBytes = base64ToBytes(kemPreKey.signature as SdkBase64);
    if (signatureBytes.length !== 64) {
      return false;
    }
    return await verifyMlKem1024PreKey(
      toCompositeIdentityV1(identity),
      kemPreKey.keyId,
      publicKeyBytes,
      kemPreKey.signature as Signature
    );
  } catch {
    return false;
  }
}

export async function verifyRemotePreKeyBundle(
  bundle: Pick<
    ClaimedPreKeyBundleDTO,
    "identity" | "ecSignedPreKey" | "kemLastResortPreKey" | "kemOneTimePreKey"
  >
): Promise<boolean> {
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

export function computeCompositeSafetyNumber(
  localIdentity: CompositeIdentityPublicDTO,
  remoteIdentity: CompositeIdentityPublicDTO,
  localUserId: string,
  remoteUserId: string
): SafetyNumber {
  return generateCompositeSafetyNumber(
    toCompositeIdentityV1(localIdentity),
    toCompositeIdentityV1(remoteIdentity),
    localUserId,
    remoteUserId,
    "aci"
  );
}

export { compareSafetyNumbers, type SafetyNumber };
