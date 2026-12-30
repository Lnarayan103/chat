import type { ClaimPreKeysInput, ClaimedPreKeyBundleDTO, DeviceKeySummaryDTO, PreKeyStatusDTO, RegisterKeysInput, RotateSignedPreKeyInput, UploadPreKeysInput } from "@narayan-chat/shared";
export declare function registerDeviceKeyBundle(userId: string, deviceDocId: string, deviceId: string, input: RegisterKeysInput): Promise<DeviceKeySummaryDTO>;
export declare function listOwnKeyDevices(userId: string): Promise<DeviceKeySummaryDTO[]>;
export declare function getActiveUserKeys(userId: string): Promise<DeviceKeySummaryDTO[]>;
export declare function getActiveDeviceKey(userId: string, deviceId: string): Promise<DeviceKeySummaryDTO>;
export declare function uploadDeviceOneTimePreKeys(userId: string, deviceDocId: string, deviceId: string, input: UploadPreKeysInput): Promise<PreKeyStatusDTO>;
/**
 * Atomically claims one EC one-time prekey and one KEM one-time prekey (if available)
 * per target active device. Concurrent claims are guaranteed never to receive the same
 * one-time prekey due to MongoDB single-document findOneAndUpdate atomicity.
 */
export declare function claimPreKeyBundles(claimerUserId: string, claimerDeviceId: string, input: ClaimPreKeysInput): Promise<ClaimedPreKeyBundleDTO[]>;
export declare function rotateDeviceSignedPreKeys(userId: string, deviceDocId: string, input: RotateSignedPreKeyInput): Promise<DeviceKeySummaryDTO>;
export declare function revokeDeviceKeys(userId: string, deviceDocId: string, deviceId: string): Promise<void>;
//# sourceMappingURL=keys.service.d.ts.map