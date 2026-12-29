import mongoose from "mongoose";
import type { ConversationDTO, PublicUserDTO } from "@narayan-chat/shared";
import { AppError } from "../../utils/errors.js";
import { isBlockedEitherWay } from "../privacy/privacy.service.js";
import { UserModel, toPublicUserDTO } from "../users/user.model.js";
import {
  ConversationModel,
  buildPrivateParticipantKey,
  toConversationDTO,
  type ConversationDocument
} from "./conversation.model.js";
import { ConversationMemberModel } from "./conversationMember.model.js";

export function assertValidObjectId(id: string, label = "ID"): void {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, "INVALID_ID", `Invalid ${label}`);
  }
}

export async function ensureConversationMembership(
  conversationId: string,
  userId: string
): Promise<ConversationDocument> {
  assertValidObjectId(conversationId, "conversationId");

  const membership = await ConversationMemberModel.findOne({ conversationId, userId })
    .select("_id")
    .lean();

  if (!membership) {
    throw new AppError(403, "FORBIDDEN", "You are not a member of this conversation");
  }

  const conversation = await ConversationModel.findById(conversationId);
  if (!conversation) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");
  }

  return conversation;
}

export async function ensureMemberRecords(
  conversationId: string,
  participantIds: string[]
): Promise<void> {
  await Promise.all(
    participantIds.map((userId) =>
      ConversationMemberModel.updateOne(
        { conversationId, userId },
        {
          $setOnInsert: {
            conversationId,
            userId,
            role: "member",
            joinedAt: new Date(),
            lastDeliveredSeq: 0,
            lastReadSeq: 0
          }
        },
        { upsert: true }
      )
    )
  );
}

export async function createOrGetPrivateConversation(
  currentUserId: string,
  participantId: string
): Promise<{ conversation: ConversationDTO; created: boolean }> {
  assertValidObjectId(participantId, "participantId");

  if (currentUserId === participantId) {
    throw new AppError(400, "INVALID_PARTICIPANT", "Cannot create a conversation with yourself");
  }

  const otherUser = await UserModel.findOne({ _id: participantId, status: "active" });
  if (!otherUser) {
    throw new AppError(404, "USER_NOT_FOUND", "Participant user not found");
  }

  const participantKey = buildPrivateParticipantKey(currentUserId, participantId);
  const sortedParticipants = [currentUserId, participantId].sort();

  let conversation = await ConversationModel.findOne({ type: "private", participantKey });
  let created = false;

  if (!conversation) {
    if (await isBlockedEitherWay(currentUserId, participantId)) {
      throw new AppError(403, "USER_BLOCKED", "Cannot start a conversation with a blocked user");
    }
    try {
      conversation = await ConversationModel.create({
        type: "private",
        participants: sortedParticipants,
        participantKey,
        lastMessageAt: null,
        lastMessageSeq: 0
      });
      created = true;
    } catch (err) {
      // Handle concurrent private conversation creation race cleanly
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: unknown }).code === 11000
      ) {
        conversation = await ConversationModel.findOne({ type: "private", participantKey });
        if (!conversation) {
          throw err;
        }
      } else {
        throw err;
      }
    }
  }

  await ensureMemberRecords(conversation._id.toString(), sortedParticipants);

  const users = await UserModel.find({ _id: { $in: sortedParticipants } });
  const profiles = users.map(toPublicUserDTO);

  return {
    conversation: toConversationDTO(conversation, profiles),
    created
  };
}

export async function listUserConversations(userId: string): Promise<ConversationDTO[]> {
  const memberships = await ConversationMemberModel.find({ userId })
    .select("conversationId")
    .lean();

  if (memberships.length === 0) {
    return [];
  }

  const conversationIds = memberships.map((m) => m.conversationId);
  const conversations = await ConversationModel.find({ _id: { $in: conversationIds } }).sort({
    lastMessageAt: -1,
    updatedAt: -1
  });

  const allUserIds = Array.from(
    new Set(conversations.flatMap((c) => c.participants.map((p) => p.toString())))
  );

  const users = await UserModel.find({ _id: { $in: allUserIds } });
  const userMap = new Map<string, PublicUserDTO>(
    users.map((u) => [u._id.toString(), toPublicUserDTO(u)])
  );

  return conversations.map((c) => {
    const profiles = c.participants
      .map((p) => userMap.get(p.toString()))
      .filter((p): p is PublicUserDTO => p !== undefined);
    return toConversationDTO(c, profiles);
  });
}

export async function getUserConversationIds(userId: string): Promise<string[]> {
  const memberships = await ConversationMemberModel.find({ userId })
    .select("conversationId")
    .lean();
  return memberships.map((m) => m.conversationId.toString());
}
