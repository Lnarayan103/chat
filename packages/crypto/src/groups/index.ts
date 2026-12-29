import type { CiphertextEnvelope } from "../encryption/index.js";

export interface GroupCipher {
  createGroupState(groupId: string): Promise<void>;
  addMember(groupId: string, userId: string, keyPackage: string): Promise<void>;
  removeMember(groupId: string, userId: string): Promise<void>;
  encryptGroupMessage(groupId: string, plaintext: Uint8Array): Promise<CiphertextEnvelope>;
  decryptGroupMessage(groupId: string, envelope: CiphertextEnvelope): Promise<Uint8Array>;
}
