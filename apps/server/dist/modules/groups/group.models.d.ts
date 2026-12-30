import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
declare const groupSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    name: string;
    description: string;
    lastMessageSeq: number;
    mlsGroupId: string;
    ciphersuite: string;
    createdBy: import("mongoose").Types.ObjectId;
    currentEpoch: number;
    avatar?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    name: string;
    description: string;
    lastMessageSeq: number;
    mlsGroupId: string;
    ciphersuite: string;
    createdBy: import("mongoose").Types.ObjectId;
    currentEpoch: number;
    avatar?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & import("mongoose").FlatRecord<{
    name: string;
    description: string;
    lastMessageSeq: number;
    mlsGroupId: string;
    ciphersuite: string;
    createdBy: import("mongoose").Types.ObjectId;
    currentEpoch: number;
    avatar?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type Group = InferSchemaType<typeof groupSchema>;
export type GroupDocument = HydratedDocument<Group>;
export declare const GroupModel: import("mongoose").Model<{
    name: string;
    description: string;
    lastMessageSeq: number;
    mlsGroupId: string;
    ciphersuite: string;
    createdBy: import("mongoose").Types.ObjectId;
    currentEpoch: number;
    avatar?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    name: string;
    description: string;
    lastMessageSeq: number;
    mlsGroupId: string;
    ciphersuite: string;
    createdBy: import("mongoose").Types.ObjectId;
    currentEpoch: number;
    avatar?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}> & {
    name: string;
    description: string;
    lastMessageSeq: number;
    mlsGroupId: string;
    ciphersuite: string;
    createdBy: import("mongoose").Types.ObjectId;
    currentEpoch: number;
    avatar?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
declare const groupMemberSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    status: "active" | "removed";
    userId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    status: "active" | "removed";
    userId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & import("mongoose").FlatRecord<{
    status: "active" | "removed";
    userId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type GroupMember = InferSchemaType<typeof groupMemberSchema>;
export type GroupMemberDocument = HydratedDocument<GroupMember>;
export declare const GroupMemberModel: import("mongoose").Model<{
    status: "active" | "removed";
    userId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    status: "active" | "removed";
    userId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}> & {
    status: "active" | "removed";
    userId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
declare const groupDeviceSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    status: "revoked" | "active" | "removed";
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    leafIndex: number;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    status: "revoked" | "active" | "removed";
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    leafIndex: number;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & import("mongoose").FlatRecord<{
    status: "revoked" | "active" | "removed";
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    leafIndex: number;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type GroupDevice = InferSchemaType<typeof groupDeviceSchema>;
export type GroupDeviceDocument = HydratedDocument<GroupDevice>;
export declare const GroupDeviceModel: import("mongoose").Model<{
    status: "revoked" | "active" | "removed";
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    leafIndex: number;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    status: "revoked" | "active" | "removed";
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    leafIndex: number;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}> & {
    status: "revoked" | "active" | "removed";
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    joinedAt: NativeDate;
    groupId: import("mongoose").Types.ObjectId;
    joinedAtEpoch: number;
    addedBy: import("mongoose").Types.ObjectId;
    leafIndex: number;
    removedInEpoch?: number | null | undefined;
} & import("mongoose").DefaultTimestampProps & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
declare const groupKeyPackageSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}, {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    ciphersuite: string;
    keyPackage: string;
    consumed: boolean;
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    ciphersuite: string;
    keyPackage: string;
    consumed: boolean;
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}>> & import("mongoose").FlatRecord<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    ciphersuite: string;
    keyPackage: string;
    consumed: boolean;
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type GroupKeyPackage = InferSchemaType<typeof groupKeyPackageSchema>;
export type GroupKeyPackageDocument = HydratedDocument<GroupKeyPackage>;
export declare const GroupKeyPackageModel: import("mongoose").Model<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    ciphersuite: string;
    keyPackage: string;
    consumed: boolean;
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    ciphersuite: string;
    keyPackage: string;
    consumed: boolean;
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}> & {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    ciphersuite: string;
    keyPackage: string;
    consumed: boolean;
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    createdAt: NativeDate;
} & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
declare const groupEpochSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}, {
    actorUserId: import("mongoose").Types.ObjectId;
    actorDeviceId: string;
    action: "remove" | "genesis" | "add" | "update";
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    commitMessage?: string | null | undefined;
    targetDeviceId?: string | null | undefined;
    targetLeafIndex?: number | null | undefined;
    createdAt: NativeDate;
}, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    actorUserId: import("mongoose").Types.ObjectId;
    actorDeviceId: string;
    action: "remove" | "genesis" | "add" | "update";
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    commitMessage?: string | null | undefined;
    targetDeviceId?: string | null | undefined;
    targetLeafIndex?: number | null | undefined;
    createdAt: NativeDate;
}>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}>> & import("mongoose").FlatRecord<{
    actorUserId: import("mongoose").Types.ObjectId;
    actorDeviceId: string;
    action: "remove" | "genesis" | "add" | "update";
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    commitMessage?: string | null | undefined;
    targetDeviceId?: string | null | undefined;
    targetLeafIndex?: number | null | undefined;
    createdAt: NativeDate;
}> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type GroupEpoch = InferSchemaType<typeof groupEpochSchema>;
export type GroupEpochDocument = HydratedDocument<GroupEpoch>;
export declare const GroupEpochModel: import("mongoose").Model<{
    actorUserId: import("mongoose").Types.ObjectId;
    actorDeviceId: string;
    action: "remove" | "genesis" | "add" | "update";
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    commitMessage?: string | null | undefined;
    targetDeviceId?: string | null | undefined;
    targetLeafIndex?: number | null | undefined;
    createdAt: NativeDate;
}, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    actorUserId: import("mongoose").Types.ObjectId;
    actorDeviceId: string;
    action: "remove" | "genesis" | "add" | "update";
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    commitMessage?: string | null | undefined;
    targetDeviceId?: string | null | undefined;
    targetLeafIndex?: number | null | undefined;
    createdAt: NativeDate;
}, {}, {}> & {
    actorUserId: import("mongoose").Types.ObjectId;
    actorDeviceId: string;
    action: "remove" | "genesis" | "add" | "update";
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    commitMessage?: string | null | undefined;
    targetDeviceId?: string | null | undefined;
    targetLeafIndex?: number | null | undefined;
    createdAt: NativeDate;
} & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
declare const groupWelcomeSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}, {
    senderDeviceId: string;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    mlsGroupId: string;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    welcomeMessage: string;
    senderUserId: import("mongoose").Types.ObjectId;
    createdAt: NativeDate;
}, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    senderDeviceId: string;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    mlsGroupId: string;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    welcomeMessage: string;
    senderUserId: import("mongoose").Types.ObjectId;
    createdAt: NativeDate;
}>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}>> & import("mongoose").FlatRecord<{
    senderDeviceId: string;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    mlsGroupId: string;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    welcomeMessage: string;
    senderUserId: import("mongoose").Types.ObjectId;
    createdAt: NativeDate;
}> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type GroupWelcome = InferSchemaType<typeof groupWelcomeSchema>;
export type GroupWelcomeDocument = HydratedDocument<GroupWelcome>;
export declare const GroupWelcomeModel: import("mongoose").Model<{
    senderDeviceId: string;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    mlsGroupId: string;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    welcomeMessage: string;
    senderUserId: import("mongoose").Types.ObjectId;
    createdAt: NativeDate;
}, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    senderDeviceId: string;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    mlsGroupId: string;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    welcomeMessage: string;
    senderUserId: import("mongoose").Types.ObjectId;
    createdAt: NativeDate;
}, {}, {}> & {
    senderDeviceId: string;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    mlsGroupId: string;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    ratchetTree: string;
    welcomeMessage: string;
    senderUserId: import("mongoose").Types.ObjectId;
    createdAt: NativeDate;
} & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
declare const groupMessageSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}, {
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    createdAt: NativeDate;
}, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    createdAt: NativeDate;
}>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}>> & import("mongoose").FlatRecord<{
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    createdAt: NativeDate;
}> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type GroupMessage = InferSchemaType<typeof groupMessageSchema>;
export type GroupMessageDocument = HydratedDocument<GroupMessage>;
export declare const GroupMessageModel: import("mongoose").Model<{
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    createdAt: NativeDate;
}, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    createdAt: NativeDate;
}, {}, {}> & {
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    createdAt: NativeDate;
} & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
declare const groupEventSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}, {
    type: "device_revoked" | "group_created" | "member_added" | "member_removed" | "device_added" | "device_removed" | "epoch_advanced" | "key_update";
    actorUserId: import("mongoose").Types.ObjectId;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    actorDeviceId?: string | null | undefined;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    targetDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    type: "device_revoked" | "group_created" | "member_added" | "member_removed" | "device_added" | "device_removed" | "epoch_advanced" | "key_update";
    actorUserId: import("mongoose").Types.ObjectId;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    actorDeviceId?: string | null | undefined;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    targetDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}>> & import("mongoose").FlatRecord<{
    type: "device_revoked" | "group_created" | "member_added" | "member_removed" | "device_added" | "device_removed" | "epoch_advanced" | "key_update";
    actorUserId: import("mongoose").Types.ObjectId;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    actorDeviceId?: string | null | undefined;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    targetDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type GroupEvent = InferSchemaType<typeof groupEventSchema>;
export type GroupEventDocument = HydratedDocument<GroupEvent>;
export declare const GroupEventModel: import("mongoose").Model<{
    type: "device_revoked" | "group_created" | "member_added" | "member_removed" | "device_added" | "device_removed" | "epoch_advanced" | "key_update";
    actorUserId: import("mongoose").Types.ObjectId;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    actorDeviceId?: string | null | undefined;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    targetDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    type: "device_revoked" | "group_created" | "member_added" | "member_removed" | "device_added" | "device_removed" | "epoch_advanced" | "key_update";
    actorUserId: import("mongoose").Types.ObjectId;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    actorDeviceId?: string | null | undefined;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    targetDeviceId?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}> & {
    type: "device_revoked" | "group_created" | "member_added" | "member_removed" | "device_added" | "device_removed" | "epoch_advanced" | "key_update";
    actorUserId: import("mongoose").Types.ObjectId;
    groupId: import("mongoose").Types.ObjectId;
    epoch: number;
    actorDeviceId?: string | null | undefined;
    targetUserId?: import("mongoose").Types.ObjectId | null | undefined;
    targetDeviceId?: string | null | undefined;
    createdAt: NativeDate;
} & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export {};
//# sourceMappingURL=group.models.d.ts.map