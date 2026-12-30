import type { SessionAddress } from "../sessions/index.js";
export interface CiphertextEnvelope {
    protocolVersion: number;
    ciphertext: string;
}
export interface MessageCipher {
    encrypt(recipient: SessionAddress, plaintext: Uint8Array): Promise<CiphertextEnvelope>;
    decrypt(sender: SessionAddress, envelope: CiphertextEnvelope): Promise<Uint8Array>;
}
//# sourceMappingURL=index.d.ts.map