import { Schema, model, type HydratedDocument, type InferSchemaType } from "mongoose";
import { GROUP_EVENT_TYPES, GROUP_ROLES, MESSAGE_TYPES } from "@narayan-chat/shared";

// 1. groups
const groupSchema = new Schema(
  {
    mlsGroupId: { type: String, required: true, unique: true, trim: true, maxlength: 128 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: "", maxlength: 300 },
    avatar: { type: String, default: null },
    ciphersuite: { type: String, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    currentEpoch: { type: Number, required: true, default: 0, min: 0 },
    lastMessageSeq: { type: Number, required: true, default: 0, min: 0 },
    lastMessageAt: { type: Date, default: null }
  },
  { collection: "groups", timestamps: true }
);

groupSchema.index({ createdBy: 1 });
groupSchema.index({ updatedAt: -1 });

export type Group = InferSchemaType<typeof groupSchema>;
export type GroupDocument = HydratedDocument<Group>;
export const GroupModel = model<Group>("Group", groupSchema);

// 2. group_members
const groupMemberSchema = new Schema(
  {
    groupId: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: GROUP_ROLES, required: true, default: "member" },
    status: { type: String, enum: ["active", "removed"], required: true, default: "active" },
    joinedAtEpoch: { type: Number, required: true, min: 0 },
    removedInEpoch: { type: Number, default: null },
    addedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    joinedAt: { type: Date, default: () => new Date() }
  },
  { collection: "group_members", timestamps: true }
);

groupMemberSchema.index({ groupId: 1, userId: 1 }, { unique: true });
groupMemberSchema.index({ userId: 1, status: 1 });

export type GroupMember = InferSchemaType<typeof groupMemberSchema>;
export type GroupMemberDocument = HydratedDocument<GroupMember>;
export const GroupMemberModel = model<GroupMember>("GroupMember", groupMemberSchema);

// 3. group_devices
const groupDeviceSchema = new Schema(
  {
    groupId: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    deviceId: { type: String, required: true, trim: true, maxlength: 128 },
    leafIndex: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["active", "removed", "revoked"], required: true, default: "active" },
    joinedAtEpoch: { type: Number, required: true, min: 0 },
    removedInEpoch: { type: Number, default: null },
    addedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    joinedAt: { type: Date, default: () => new Date() }
  },
  { collection: "group_devices", timestamps: true }
);

groupDeviceSchema.index({ groupId: 1, userId: 1, deviceId: 1 }, { unique: true });
groupDeviceSchema.index({ groupId: 1, status: 1 });
groupDeviceSchema.index({ userId: 1, deviceId: 1, status: 1 });

export type GroupDevice = InferSchemaType<typeof groupDeviceSchema>;
export type GroupDeviceDocument = HydratedDocument<GroupDevice>;
export const GroupDeviceModel = model<GroupDevice>("GroupDevice", groupDeviceSchema);

// 4. group_key_packages (single-use public MLS KeyPackages; zero private keys stored)
const groupKeyPackageSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    deviceDocId: { type: Schema.Types.ObjectId, ref: "Device", required: true },
    deviceId: { type: String, required: true, trim: true, maxlength: 128 },
    ciphersuite: { type: String, required: true },
    keyPackage: { type: String, required: true },
    consumed: { type: Boolean, default: false },
    consumedAt: { type: Date, default: null },
    consumedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    consumedByDeviceId: { type: String, default: null }
  },
  { collection: "group_key_packages", timestamps: { createdAt: true, updatedAt: false } }
);

groupKeyPackageSchema.index({ userId: 1, deviceId: 1, consumed: 1, createdAt: 1 });

export type GroupKeyPackage = InferSchemaType<typeof groupKeyPackageSchema>;
export type GroupKeyPackageDocument = HydratedDocument<GroupKeyPackage>;
export const GroupKeyPackageModel = model<GroupKeyPackage>("GroupKeyPackage", groupKeyPackageSchema);

// 5. group_epochs (public MLS commit wire messages + public ratchet tree snapshots)
const groupEpochSchema = new Schema(
  {
    groupId: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    epoch: { type: Number, required: true, min: 0 },
    action: { type: String, enum: ["genesis", "add", "remove", "update"], required: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    actorDeviceId: { type: String, required: true },
    commitMessage: { type: String, default: null },
    ratchetTree: { type: String, required: true },
    targetUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    targetDeviceId: { type: String, default: null },
    targetLeafIndex: { type: Number, default: null }
  },
  { collection: "group_epochs", timestamps: { createdAt: true, updatedAt: false } }
);

groupEpochSchema.index({ groupId: 1, epoch: 1 }, { unique: true });

export type GroupEpoch = InferSchemaType<typeof groupEpochSchema>;
export type GroupEpochDocument = HydratedDocument<GroupEpoch>;
export const GroupEpochModel = model<GroupEpoch>("GroupEpoch", groupEpochSchema);

// Welcome delivery mailbox for joining devices (public/encrypted-for-recipient mls_welcome)
const groupWelcomeSchema = new Schema(
  {
    groupId: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    mlsGroupId: { type: String, required: true },
    epoch: { type: Number, required: true, min: 0 },
    recipientUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    recipientDeviceId: { type: String, required: true },
    welcomeMessage: { type: String, required: true },
    ratchetTree: { type: String, required: true },
    senderUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    senderDeviceId: { type: String, required: true }
  },
  { collection: "group_welcomes", timestamps: { createdAt: true, updatedAt: false } }
);

groupWelcomeSchema.index({ recipientUserId: 1, recipientDeviceId: 1, createdAt: 1 });
groupWelcomeSchema.index({ groupId: 1, epoch: 1 });

export type GroupWelcome = InferSchemaType<typeof groupWelcomeSchema>;
export type GroupWelcomeDocument = HydratedDocument<GroupWelcome>;
export const GroupWelcomeModel = model<GroupWelcome>("GroupWelcome", groupWelcomeSchema);

// 6. group_messages (MLS PrivateMessage ciphertext only; zero plaintext stored)
const groupMessageSchema = new Schema(
  {
    groupId: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    epoch: { type: Number, required: true, min: 0 },
    seq: { type: Number, required: true, min: 1 },
    senderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    senderDeviceId: { type: String, required: true },
    clientMessageId: { type: String, required: true },
    type: { type: String, enum: MESSAGE_TYPES, default: "text" },
    ciphertext: { type: String, required: true },
    protocolVersion: { type: Number, required: true, default: 3 }
  },
  { collection: "group_messages", timestamps: { createdAt: true, updatedAt: false } }
);

groupMessageSchema.index({ groupId: 1, senderId: 1, senderDeviceId: 1, clientMessageId: 1 }, { unique: true });
groupMessageSchema.index({ groupId: 1, seq: -1 }, { unique: true });
groupMessageSchema.index({ groupId: 1, epoch: 1, seq: 1 });

export type GroupMessage = InferSchemaType<typeof groupMessageSchema>;
export type GroupMessageDocument = HydratedDocument<GroupMessage>;
export const GroupMessageModel = model<GroupMessage>("GroupMessage", groupMessageSchema);

// 7. group_events (membership & epoch audit trail)
const groupEventSchema = new Schema(
  {
    groupId: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    epoch: { type: Number, required: true, min: 0 },
    type: { type: String, enum: GROUP_EVENT_TYPES, required: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    actorDeviceId: { type: String, default: null },
    targetUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    targetDeviceId: { type: String, default: null }
  },
  { collection: "group_events", timestamps: { createdAt: true, updatedAt: false } }
);

groupEventSchema.index({ groupId: 1, epoch: 1, createdAt: 1 });

export type GroupEvent = InferSchemaType<typeof groupEventSchema>;
export type GroupEventDocument = HydratedDocument<GroupEvent>;
export const GroupEventModel = model<GroupEvent>("GroupEvent", groupEventSchema);
