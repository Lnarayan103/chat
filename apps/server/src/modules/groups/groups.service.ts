import { inspectMlsWireFormat, isValidEncodedRatchetTree } from "@narayan-chat/crypto";
import {
  MLS_CIPHERSUITE_NAME,
  MLS_ENVELOPE_PROTOCOL_VERSION,
  type ClaimMlsKeyPackageInput,
  type ClaimedMlsKeyPackageDTO,
  type CommitMlsEpochInput,
  type CreateMlsGroupInput,
  type GroupDTO,
  type GroupDetailsDTO,
  type GroupDeviceDTO,
  type GroupEpochDTO,
  type GroupEventDTO,
  type GroupEventType,
  type GroupMessageDTO,
  type GroupWelcomeDTO,
  type PaginatedGroupMessagesResponse,
  type SendGroupMessageInput,
  type UploadMlsKeyPackagesInput
} from "@narayan-chat/shared";
import { AppError } from "../../utils/errors.js";
import { assertValidObjectId } from "../conversations/conversations.service.js";
import { DeviceModel } from "../devices/device.model.js";
import { UserModel } from "../users/user.model.js";
import {
  GroupDeviceModel,
  GroupEpochModel,
  GroupEventModel,
  GroupKeyPackageModel,
  GroupMemberModel,
  GroupMessageModel,
  GroupModel,
  GroupWelcomeModel,
  type GroupDeviceDocument,
  type GroupDocument,
  type GroupEpochDocument,
  type GroupEventDocument,
  type GroupMessageDocument,
  type GroupWelcomeDocument
} from "./group.models.js";

export interface DeviceTarget {
  userId: string;
  deviceId: string;
}

function toGroupDTO(doc: GroupDocument): GroupDTO {
  return {
    id: doc._id.toString(),
    mlsGroupId: doc.mlsGroupId,
    name: doc.name,
    description: doc.description,
    avatar: doc.avatar ?? null,
    ciphersuite: doc.ciphersuite,
    createdBy: doc.createdBy.toString(),
    currentEpoch: doc.currentEpoch,
    lastMessageSeq: doc.lastMessageSeq,
    lastMessageAt: doc.lastMessageAt ? doc.lastMessageAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString()
  };
}

function toGroupDeviceDTO(doc: GroupDeviceDocument): GroupDeviceDTO {
  return {
    groupId: doc.groupId.toString(),
    userId: doc.userId.toString(),
    deviceId: doc.deviceId,
    leafIndex: doc.leafIndex,
    status: doc.status,
    joinedAtEpoch: doc.joinedAtEpoch,
    removedInEpoch: doc.removedInEpoch ?? null,
    addedBy: doc.addedBy.toString(),
    joinedAt: doc.joinedAt.toISOString()
  };
}

function toGroupEpochDTO(doc: GroupEpochDocument): GroupEpochDTO {
  return {
    groupId: doc.groupId.toString(),
    epoch: doc.epoch,
    action: doc.action,
    actorUserId: doc.actorUserId.toString(),
    actorDeviceId: doc.actorDeviceId,
    commitMessage: doc.commitMessage ?? null,
    ratchetTree: doc.ratchetTree,
    targetUserId: doc.targetUserId ? doc.targetUserId.toString() : null,
    targetDeviceId: doc.targetDeviceId ?? null,
    targetLeafIndex: doc.targetLeafIndex ?? null,
    createdAt: doc.createdAt.toISOString()
  };
}

function toGroupWelcomeDTO(doc: GroupWelcomeDocument): GroupWelcomeDTO {
  return {
    groupId: doc.groupId.toString(),
    mlsGroupId: doc.mlsGroupId,
    epoch: doc.epoch,
    recipientUserId: doc.recipientUserId.toString(),
    recipientDeviceId: doc.recipientDeviceId,
    welcomeMessage: doc.welcomeMessage,
    ratchetTree: doc.ratchetTree,
    senderUserId: doc.senderUserId.toString(),
    senderDeviceId: doc.senderDeviceId,
    createdAt: doc.createdAt.toISOString()
  };
}

function toGroupMessageDTO(doc: GroupMessageDocument): GroupMessageDTO {
  return {
    id: doc._id.toString(),
    groupId: doc.groupId.toString(),
    epoch: doc.epoch,
    seq: doc.seq,
    senderId: doc.senderId.toString(),
    senderDeviceId: doc.senderDeviceId,
    clientMessageId: doc.clientMessageId,
    type: doc.type,
    ciphertext: doc.ciphertext,
    protocolVersion: doc.protocolVersion,
    createdAt: doc.createdAt.toISOString()
  };
}

function toGroupEventDTO(doc: GroupEventDocument): GroupEventDTO {
  return {
    id: doc._id.toString(),
    groupId: doc.groupId.toString(),
    epoch: doc.epoch,
    type: doc.type,
    actorUserId: doc.actorUserId.toString(),
    actorDeviceId: doc.actorDeviceId ?? null,
    targetUserId: doc.targetUserId ? doc.targetUserId.toString() : null,
    targetDeviceId: doc.targetDeviceId ?? null,
    createdAt: doc.createdAt.toISOString()
  };
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

async function getActiveDeviceTargets(groupId: string): Promise<DeviceTarget[]> {
  const devices = await GroupDeviceModel.find({ groupId, status: "active" })
    .select("userId deviceId")
    .lean();
  return devices.map((d) => ({
    userId: d.userId.toString(),
    deviceId: d.deviceId
  }));
}

async function requireActiveGroupDevice(groupId: string, userId: string, deviceId: string) {
  assertValidObjectId(groupId, "groupId");

  const [group, deviceRecord, memberRecord] = await Promise.all([
    GroupModel.findById(groupId),
    GroupDeviceModel.findOne({ groupId, userId, deviceId }),
    GroupMemberModel.findOne({ groupId, userId })
  ]);

  if (!group) {
    throw new AppError(404, "GROUP_NOT_FOUND", "Group not found");
  }

  if (!deviceRecord || !memberRecord) {
    throw new AppError(403, "FORBIDDEN", "This device is not a member of this group");
  }

  if (deviceRecord.status !== "active" || memberRecord.status !== "active") {
    throw new AppError(403, "FORBIDDEN", "This device has been removed or revoked from the group");
  }

  return { group, deviceRecord, memberRecord };
}

export async function uploadMlsKeyPackages(
  userId: string,
  deviceDocId: string,
  deviceId: string,
  input: UploadMlsKeyPackagesInput
): Promise<{ available: number }> {
  if (input.ciphersuite !== MLS_CIPHERSUITE_NAME) {
    throw new AppError(400, "UNSUPPORTED_CIPHERSUITE", `Only ${MLS_CIPHERSUITE_NAME} is supported`);
  }

  const device = await DeviceModel.findOne({ _id: deviceDocId, userId, revoked: false }).select("_id").lean();
  if (!device) {
    throw new AppError(403, "DEVICE_REVOKED", "Revoked or unknown device cannot upload MLS KeyPackages");
  }

  for (const kp of input.keyPackages) {
    const inspected = inspectMlsWireFormat(kp);
    if (!inspected.valid || inspected.wireformat !== "mls_key_package") {
      throw new AppError(400, "INVALID_KEY_PACKAGE", "Invalid RFC 9420 mls_key_package wire message");
    }
  }

  await GroupKeyPackageModel.insertMany(
    input.keyPackages.map((keyPackage) => ({
      userId,
      deviceDocId,
      deviceId,
      ciphersuite: input.ciphersuite,
      keyPackage,
      consumed: false
    }))
  );

  const available = await GroupKeyPackageModel.countDocuments({
    userId,
    deviceId,
    consumed: false
  });
  return { available };
}

export async function claimMlsKeyPackages(
  claimerUserId: string,
  claimerDeviceId: string,
  input: ClaimMlsKeyPackageInput
): Promise<ClaimedMlsKeyPackageDTO[]> {
  assertValidObjectId(input.userId, "userId");

  const user = await UserModel.findOne({ _id: input.userId, status: "active" }).select("_id").lean();
  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found");
  }

  let targetDevices;
  if (input.deviceId) {
    const single = await DeviceModel.findOne({ userId: input.userId, deviceId: input.deviceId });
    if (!single) {
      throw new AppError(404, "DEVICE_NOT_FOUND", "Device not found");
    }
    if (single.revoked) {
      throw new AppError(403, "DEVICE_REVOKED", "Target device has been revoked");
    }
    targetDevices = [single];
  } else {
    targetDevices = await DeviceModel.find({ userId: input.userId, revoked: false });
  }

  const results: ClaimedMlsKeyPackageDTO[] = [];
  const now = new Date();

  for (const dev of targetDevices) {
    const claimed = await GroupKeyPackageModel.findOneAndUpdate(
      {
        userId: input.userId,
        deviceId: dev.deviceId,
        consumed: false
      },
      {
        $set: {
          consumed: true,
          consumedAt: now,
          consumedByUserId: claimerUserId,
          consumedByDeviceId: claimerDeviceId
        }
      },
      { sort: { createdAt: 1 }, new: true }
    );

    if (claimed) {
      results.push({
        id: claimed._id.toString(),
        userId: claimed.userId.toString(),
        deviceId: claimed.deviceId,
        ciphersuite: claimed.ciphersuite,
        keyPackage: claimed.keyPackage
      });
    }
  }

  if (results.length === 0) {
    throw new AppError(404, "KEY_PACKAGE_EXHAUSTED", "No unused MLS KeyPackages available for target device(s)");
  }

  return results;
}

export async function createMlsGroup(
  creatorUserId: string,
  creatorDeviceId: string,
  input: CreateMlsGroupInput
): Promise<GroupDTO> {
  if (input.ciphersuite !== MLS_CIPHERSUITE_NAME) {
    throw new AppError(400, "UNSUPPORTED_CIPHERSUITE", `Only ${MLS_CIPHERSUITE_NAME} is supported`);
  }

  if (!isValidEncodedRatchetTree(input.initialRatchetTree)) {
    throw new AppError(400, "INVALID_RATCHET_TREE", "Invalid RFC 9420 ratchet tree encoding");
  }

  const group = await GroupModel.create({
    mlsGroupId: input.mlsGroupId,
    name: input.name,
    description: input.description,
    ciphersuite: input.ciphersuite,
    createdBy: creatorUserId,
    currentEpoch: 0,
    lastMessageSeq: 0,
    lastMessageAt: null
  });

  await Promise.all([
    GroupMemberModel.create({
      groupId: group._id,
      userId: creatorUserId,
      role: "owner",
      status: "active",
      joinedAtEpoch: 0,
      addedBy: creatorUserId
    }),
    GroupDeviceModel.create({
      groupId: group._id,
      userId: creatorUserId,
      deviceId: creatorDeviceId,
      leafIndex: 0,
      status: "active",
      joinedAtEpoch: 0,
      addedBy: creatorUserId
    }),
    GroupEpochModel.create({
      groupId: group._id,
      epoch: 0,
      action: "genesis",
      actorUserId: creatorUserId,
      actorDeviceId: creatorDeviceId,
      commitMessage: null,
      ratchetTree: input.initialRatchetTree
    }),
    GroupEventModel.create({
      groupId: group._id,
      epoch: 0,
      type: "group_created",
      actorUserId: creatorUserId,
      actorDeviceId: creatorDeviceId
    })
  ]);

  return toGroupDTO(group);
}

export async function listUserGroups(userId: string, deviceId: string): Promise<GroupDTO[]> {
  const deviceMemberships = await GroupDeviceModel.find({ userId, deviceId, status: "active" })
    .select("groupId")
    .lean();

  if (deviceMemberships.length === 0) {
    return [];
  }

  const groups = await GroupModel.find({
    _id: { $in: deviceMemberships.map((m) => m.groupId) }
  }).sort({ lastMessageAt: -1, updatedAt: -1 });

  return groups.map(toGroupDTO);
}

export async function getGroupDetails(
  groupId: string,
  userId: string,
  deviceId: string
): Promise<GroupDetailsDTO> {
  const { group } = await requireActiveGroupDevice(groupId, userId, deviceId);

  const [members, devices, latestEpoch] = await Promise.all([
    GroupMemberModel.find({ groupId }).lean(),
    GroupDeviceModel.find({ groupId }).sort({ leafIndex: 1 }),
    GroupEpochModel.findOne({ groupId }).sort({ epoch: -1 }).lean()
  ]);

  return {
    group: toGroupDTO(group),
    members: members.map((m) => ({
      userId: m.userId.toString(),
      role: m.role,
      status: m.status,
      joinedAtEpoch: m.joinedAtEpoch,
      removedInEpoch: m.removedInEpoch ?? null
    })),
    devices: devices.map(toGroupDeviceDTO),
    latestRatchetTree: latestEpoch?.ratchetTree ?? ""
  };
}

export async function commitGroupEpoch(
  groupId: string,
  actorUserId: string,
  actorDeviceId: string,
  input: CommitMlsEpochInput
): Promise<{
  group: GroupDTO;
  epoch: GroupEpochDTO;
  event: GroupEventDTO;
  existingTargets: DeviceTarget[];
  welcomes: GroupWelcomeDTO[];
}> {
  const { group, memberRecord } = await requireActiveGroupDevice(groupId, actorUserId, actorDeviceId);

  // Only owner/admin may add or remove members/devices
  if ((input.action === "add" || input.action === "remove") && memberRecord.role === "member") {
    throw new AppError(403, "FORBIDDEN", "Only group owners or admins may change membership");
  }

  const commitWire = inspectMlsWireFormat(input.commitMessage);
  if (
    !commitWire.valid ||
    (commitWire.wireformat !== "mls_private_message" && commitWire.wireformat !== "mls_public_message")
  ) {
    throw new AppError(400, "INVALID_COMMIT_MESSAGE", "Invalid RFC 9420 MLS Commit wire message");
  }

  if (!isValidEncodedRatchetTree(input.ratchetTree)) {
    throw new AppError(400, "INVALID_RATCHET_TREE", "Invalid RFC 9420 ratchet tree encoding");
  }

  if (input.action === "add") {
    if (!input.welcomeTargets || input.welcomeTargets.length === 0) {
      throw new AppError(400, "MISSING_WELCOME", "Add commit requires at least one welcomeTarget");
    }
    for (const wt of input.welcomeTargets) {
      assertValidObjectId(wt.userId, "welcomeTarget.userId");
      const welcomeWire = inspectMlsWireFormat(wt.welcomeMessage);
      if (!welcomeWire.valid || welcomeWire.wireformat !== "mls_welcome") {
        throw new AppError(400, "INVALID_WELCOME_MESSAGE", "Invalid RFC 9420 mls_welcome message");
      }
      const targetDevice = await DeviceModel.findOne({
        userId: wt.userId,
        deviceId: wt.deviceId,
        revoked: false
      })
        .select("_id")
        .lean();
      if (!targetDevice) {
        throw new AppError(403, "DEVICE_REVOKED", "Cannot add unknown or revoked device to group");
      }
    }
  }

  if (input.action === "remove") {
    if (!input.targetUserId || !input.targetDeviceId) {
      throw new AppError(400, "MISSING_TARGET", "Remove commit requires targetUserId and targetDeviceId");
    }
    assertValidObjectId(input.targetUserId, "targetUserId");
  }

  const nextEpoch = input.expectedEpoch + 1;

  // Snapshot existing active devices BEFORE mutating membership so add-commit goes only to existing devices
  const preCommitActiveDevices = await getActiveDeviceTargets(groupId);

  // Optimistic atomic CAS prevents concurrent commit forks at the same epoch
  const advancedGroup = await GroupModel.findOneAndUpdate(
    { _id: group._id, currentEpoch: input.expectedEpoch },
    { $set: { currentEpoch: nextEpoch } },
    { new: true }
  );

  if (!advancedGroup) {
    const latest = await GroupModel.findById(group._id).select("currentEpoch").lean();
    throw new AppError(
      409,
      "EPOCH_CONFLICT",
      "Group epoch has already advanced; sync latest commits and retry",
      { currentEpoch: latest?.currentEpoch ?? group.currentEpoch }
    );
  }

  const epochDoc = await GroupEpochModel.create({
    groupId: group._id,
    epoch: nextEpoch,
    action: input.action,
    actorUserId,
    actorDeviceId,
    commitMessage: input.commitMessage,
    ratchetTree: input.ratchetTree,
    targetUserId: input.targetUserId ?? null,
    targetDeviceId: input.targetDeviceId ?? null,
    targetLeafIndex: input.targetLeafIndex ?? null
  });

  const createdWelcomes: GroupWelcomeDocument[] = [];
  let eventType: GroupEventType = "key_update";
  let notifyTargets = preCommitActiveDevices;

  if (input.action === "add" && input.welcomeTargets) {
    for (const wt of input.welcomeTargets) {
      const existingMember = await GroupMemberModel.findOne({ groupId: group._id, userId: wt.userId });
      if (!existingMember) {
        await GroupMemberModel.create({
          groupId: group._id,
          userId: wt.userId,
          role: input.newMemberRole ?? "member",
          status: "active",
          joinedAtEpoch: nextEpoch,
          addedBy: actorUserId
        });
        eventType = "member_added";
      } else {
        if (existingMember.status !== "active") {
          existingMember.status = "active";
          existingMember.joinedAtEpoch = nextEpoch;
          existingMember.removedInEpoch = null;
          await existingMember.save();
          eventType = "member_added";
        } else {
          eventType = "device_added";
        }
      }

      await GroupDeviceModel.findOneAndUpdate(
        { groupId: group._id, userId: wt.userId, deviceId: wt.deviceId },
        {
          $set: {
            leafIndex: wt.leafIndex,
            status: "active",
            joinedAtEpoch: nextEpoch,
            removedInEpoch: null,
            addedBy: actorUserId,
            joinedAt: new Date()
          }
        },
        { upsert: true, new: true }
      );

      const welcomeDoc = await GroupWelcomeModel.create({
        groupId: group._id,
        mlsGroupId: group.mlsGroupId,
        epoch: nextEpoch,
        recipientUserId: wt.userId,
        recipientDeviceId: wt.deviceId,
        welcomeMessage: wt.welcomeMessage,
        ratchetTree: input.ratchetTree,
        senderUserId: actorUserId,
        senderDeviceId: actorDeviceId
      });
      createdWelcomes.push(welcomeDoc);
    }
  } else if (input.action === "remove" && input.targetUserId && input.targetDeviceId) {
    const removedDevice = await GroupDeviceModel.findOneAndUpdate(
      { groupId: group._id, userId: input.targetUserId, deviceId: input.targetDeviceId },
      { $set: { status: "removed", removedInEpoch: nextEpoch } },
      { new: true }
    );

    if (!removedDevice) {
      throw new AppError(404, "GROUP_DEVICE_NOT_FOUND", "Target device is not in this group");
    }

    const remainingUserDevices = await GroupDeviceModel.countDocuments({
      groupId: group._id,
      userId: input.targetUserId,
      status: "active"
    });

    if (remainingUserDevices === 0) {
      await GroupMemberModel.updateOne(
        { groupId: group._id, userId: input.targetUserId },
        { $set: { status: "removed", removedInEpoch: nextEpoch } }
      );
      eventType = "member_removed";
    } else {
      eventType = "device_removed";
    }

    // Deliver Remove commit ONLY to remaining active devices (exclude the removed device!)
    notifyTargets = preCommitActiveDevices.filter(
      (t) => !(t.userId === input.targetUserId && t.deviceId === input.targetDeviceId)
    );
  }

  const eventDoc = await GroupEventModel.create({
    groupId: group._id,
    epoch: nextEpoch,
    type: eventType,
    actorUserId,
    actorDeviceId,
    targetUserId: input.targetUserId ?? input.welcomeTargets?.[0]?.userId ?? null,
    targetDeviceId: input.targetDeviceId ?? input.welcomeTargets?.[0]?.deviceId ?? null
  });

  return {
    group: toGroupDTO(advancedGroup),
    epoch: toGroupEpochDTO(epochDoc),
    event: toGroupEventDTO(eventDoc),
    existingTargets: notifyTargets,
    welcomes: createdWelcomes.map(toGroupWelcomeDTO)
  };
}

export async function listGroupEpochs(
  groupId: string,
  userId: string,
  deviceId: string,
  afterEpoch: number
): Promise<{ epochs: GroupEpochDTO[]; currentEpoch: number }> {
  assertValidObjectId(groupId, "groupId");

  const [group, deviceRecord] = await Promise.all([
    GroupModel.findById(groupId),
    GroupDeviceModel.findOne({ groupId, userId, deviceId })
  ]);

  if (!group) {
    throw new AppError(404, "GROUP_NOT_FOUND", "Group not found");
  }
  if (!deviceRecord) {
    throw new AppError(403, "FORBIDDEN", "This device is not a member of this group");
  }

  const epochFilter: Record<string, unknown> = {
    $gt: afterEpoch,
    $gte: deviceRecord.joinedAtEpoch
  };

  if (deviceRecord.status !== "active" && typeof deviceRecord.removedInEpoch === "number") {
    if (afterEpoch >= deviceRecord.removedInEpoch - 1) {
      throw new AppError(403, "FORBIDDEN", "Removed or revoked device cannot access future epochs");
    }
    epochFilter.$lt = deviceRecord.removedInEpoch;
  }

  const epochs = await GroupEpochModel.find({
    groupId,
    epoch: epochFilter
  }).sort({ epoch: 1 });

  return {
    epochs: epochs.map(toGroupEpochDTO),
    currentEpoch: group.currentEpoch
  };
}

export async function listPendingWelcomes(
  userId: string,
  deviceId: string
): Promise<GroupWelcomeDTO[]> {
  const welcomes = await GroupWelcomeModel.find({
    recipientUserId: userId,
    recipientDeviceId: deviceId
  }).sort({ createdAt: 1 });

  return welcomes.map(toGroupWelcomeDTO);
}

export async function sendGroupMessage(
  groupId: string,
  senderId: string,
  senderDeviceId: string,
  input: SendGroupMessageInput
): Promise<{
  message: GroupMessageDTO;
  duplicate: boolean;
  activeTargets: DeviceTarget[];
}> {
  const { group } = await requireActiveGroupDevice(groupId, senderId, senderDeviceId);

  const wire = inspectMlsWireFormat(input.ciphertext);
  if (!wire.valid || wire.wireformat !== "mls_private_message") {
    throw new AppError(400, "INVALID_MLS_MESSAGE", "Group ciphertext must be a valid RFC 9420 mls_private_message");
  }

  // Check idempotency before epoch/seq checks
  const preExisting = await GroupMessageModel.findOne({
    groupId,
    senderId,
    senderDeviceId,
    clientMessageId: input.clientMessageId
  });
  const activeTargets = await getActiveDeviceTargets(groupId);

  if (preExisting) {
    return {
      message: toGroupMessageDTO(preExisting),
      duplicate: true,
      activeTargets
    };
  }

  // Enforce current epoch so stale/removed epochs cannot inject messages after commit advances epoch
  if (input.epoch !== group.currentEpoch) {
    throw new AppError(
      409,
      "EPOCH_MISMATCH",
      `Message epoch ${input.epoch} does not match current group epoch ${group.currentEpoch}`,
      { currentEpoch: group.currentEpoch }
    );
  }

  const updatedGroup = await GroupModel.findByIdAndUpdate(
    group._id,
    { $inc: { lastMessageSeq: 1 }, $set: { lastMessageAt: new Date() } },
    { new: true }
  );

  if (!updatedGroup) {
    throw new AppError(404, "GROUP_NOT_FOUND", "Group not found");
  }

  try {
    const doc = await GroupMessageModel.create({
      groupId: group._id,
      epoch: input.epoch,
      seq: updatedGroup.lastMessageSeq,
      senderId,
      senderDeviceId,
      clientMessageId: input.clientMessageId,
      type: input.type,
      ciphertext: input.ciphertext,
      protocolVersion: MLS_ENVELOPE_PROTOCOL_VERSION
    });

    return {
      message: toGroupMessageDTO(doc),
      duplicate: false,
      activeTargets
    };
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      const existing = await GroupMessageModel.findOne({
        groupId,
        senderId,
        senderDeviceId,
        clientMessageId: input.clientMessageId
      });
      if (existing) {
        return {
          message: toGroupMessageDTO(existing),
          duplicate: true,
          activeTargets
        };
      }
    }
    throw err;
  }
}

export async function listGroupMessages(
  groupId: string,
  userId: string,
  deviceId: string,
  options: { cursor?: number; afterSeq?: number; limit: number }
): Promise<PaginatedGroupMessagesResponse> {
  assertValidObjectId(groupId, "groupId");

  const [group, deviceRecord] = await Promise.all([
    GroupModel.findById(groupId),
    GroupDeviceModel.findOne({ groupId, userId, deviceId })
  ]);

  if (!group) {
    throw new AppError(404, "GROUP_NOT_FOUND", "Group not found");
  }
  if (!deviceRecord) {
    throw new AppError(403, "FORBIDDEN", "This device is not a member of this group");
  }

  // Enforce strict epoch-scoped history access policy:
  // - New members only see epoch >= joinedAtEpoch
  // - Removed/revoked members only see epoch < removedInEpoch
  const epochFilter: Record<string, number> = {
    $gte: deviceRecord.joinedAtEpoch
  };
  if (deviceRecord.status !== "active" && typeof deviceRecord.removedInEpoch === "number") {
    epochFilter.$lt = deviceRecord.removedInEpoch;
  }

  if (options.afterSeq !== undefined) {
    const docs = await GroupMessageModel.find({
      groupId,
      epoch: epochFilter,
      seq: { $gt: options.afterSeq }
    })
      .sort({ seq: 1 })
      .limit(options.limit + 1);

    const hasMore = docs.length > options.limit;
    const page = hasMore ? docs.slice(0, options.limit) : docs;
    return {
      messages: page.map(toGroupMessageDTO),
      nextCursor: hasMore && page.at(-1) ? page.at(-1)!.seq : null,
      hasMore,
      lastMessageSeq: group.lastMessageSeq,
      currentEpoch: group.currentEpoch
    };
  }

  const filter: Record<string, unknown> = { groupId, epoch: epochFilter };
  if (options.cursor !== undefined) {
    filter.seq = { $lt: options.cursor };
  }

  const docs = await GroupMessageModel.find(filter)
    .sort({ seq: -1 })
    .limit(options.limit + 1);

  const hasMore = docs.length > options.limit;
  const page = hasMore ? docs.slice(0, options.limit) : docs;
  return {
    messages: page.map(toGroupMessageDTO),
    nextCursor: hasMore && page.at(-1) ? page.at(-1)!.seq : null,
    hasMore,
    lastMessageSeq: group.lastMessageSeq,
    currentEpoch: group.currentEpoch
  };
}

export async function listGroupEvents(
  groupId: string,
  userId: string,
  deviceId: string,
  afterEpoch: number
): Promise<GroupEventDTO[]> {
  const { deviceRecord } = await requireActiveGroupDevice(groupId, userId, deviceId);

  const events = await GroupEventModel.find({
    groupId,
    epoch: { $gt: afterEpoch, $gte: deviceRecord.joinedAtEpoch }
  }).sort({ epoch: 1, createdAt: 1 });

  return events.map(toGroupEventDTO);
}

/**
 * Called during device revocation: deletes unused MLS KeyPackages for the device,
 * immediately marks its group_devices rows revoked, and returns events so admins
 * are notified to commit an RFC 9420 Remove for the revoked leaf.
 */
export async function revokeDeviceFromGroups(
  userId: string,
  deviceId: string
): Promise<Array<{ event: GroupEventDTO; notifyTargets: DeviceTarget[] }>> {
  await GroupKeyPackageModel.deleteMany({ userId, deviceId, consumed: false });

  const activeGroupDevices = await GroupDeviceModel.find({
    userId,
    deviceId,
    status: "active"
  });

  const notifications: Array<{ event: GroupEventDTO; notifyTargets: DeviceTarget[] }> = [];

  for (const gd of activeGroupDevices) {
    const group = await GroupModel.findById(gd.groupId).select("_id currentEpoch").lean();
    if (!group) continue;

    gd.status = "revoked";
    gd.removedInEpoch = group.currentEpoch;
    await gd.save();

    const eventDoc = await GroupEventModel.create({
      groupId: gd.groupId,
      epoch: group.currentEpoch,
      type: "device_revoked",
      actorUserId: userId,
      actorDeviceId: deviceId,
      targetUserId: userId,
      targetDeviceId: deviceId
    });

    const notifyTargets = await getActiveDeviceTargets(gd.groupId.toString());
    notifications.push({
      event: toGroupEventDTO(eventDoc),
      notifyTargets
    });
  }

  return notifications;
}
