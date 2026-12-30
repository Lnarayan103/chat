import { type ClaimMlsKeyPackageInput, type ClaimedMlsKeyPackageDTO, type CommitMlsEpochInput, type CreateMlsGroupInput, type GroupDTO, type GroupDetailsDTO, type GroupEpochDTO, type GroupEventDTO, type GroupMessageDTO, type GroupWelcomeDTO, type PaginatedGroupMessagesResponse, type SendGroupMessageInput, type UploadMlsKeyPackagesInput } from "@narayan-chat/shared";
export interface DeviceTarget {
    userId: string;
    deviceId: string;
}
export declare function uploadMlsKeyPackages(userId: string, deviceDocId: string, deviceId: string, input: UploadMlsKeyPackagesInput): Promise<{
    available: number;
}>;
export declare function claimMlsKeyPackages(claimerUserId: string, claimerDeviceId: string, input: ClaimMlsKeyPackageInput): Promise<ClaimedMlsKeyPackageDTO[]>;
export declare function createMlsGroup(creatorUserId: string, creatorDeviceId: string, input: CreateMlsGroupInput): Promise<GroupDTO>;
export declare function listUserGroups(userId: string, deviceId: string): Promise<GroupDTO[]>;
export declare function getGroupDetails(groupId: string, userId: string, deviceId: string): Promise<GroupDetailsDTO>;
export declare function commitGroupEpoch(groupId: string, actorUserId: string, actorDeviceId: string, input: CommitMlsEpochInput): Promise<{
    group: GroupDTO;
    epoch: GroupEpochDTO;
    event: GroupEventDTO;
    existingTargets: DeviceTarget[];
    welcomes: GroupWelcomeDTO[];
}>;
export declare function listGroupEpochs(groupId: string, userId: string, deviceId: string, afterEpoch: number): Promise<{
    epochs: GroupEpochDTO[];
    currentEpoch: number;
}>;
export declare function listPendingWelcomes(userId: string, deviceId: string): Promise<GroupWelcomeDTO[]>;
export declare function sendGroupMessage(groupId: string, senderId: string, senderDeviceId: string, input: SendGroupMessageInput): Promise<{
    message: GroupMessageDTO;
    duplicate: boolean;
    activeTargets: DeviceTarget[];
}>;
export declare function listGroupMessages(groupId: string, userId: string, deviceId: string, options: {
    cursor?: number;
    afterSeq?: number;
    limit: number;
}): Promise<PaginatedGroupMessagesResponse>;
export declare function listGroupEvents(groupId: string, userId: string, deviceId: string, afterEpoch: number): Promise<GroupEventDTO[]>;
/**
 * Called during device revocation: deletes unused MLS KeyPackages for the device,
 * immediately marks its group_devices rows revoked, and returns events so admins
 * are notified to commit an RFC 9420 Remove for the revoked leaf.
 */
export declare function revokeDeviceFromGroups(userId: string, deviceId: string): Promise<Array<{
    event: GroupEventDTO;
    notifyTargets: DeviceTarget[];
}>>;
//# sourceMappingURL=groups.service.d.ts.map