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
