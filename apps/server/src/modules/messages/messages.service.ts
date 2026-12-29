import type {
  MessageReceiptDTO,
  PaginatedMessagesResponse,
  ReceiptStatus,
  SendMessageInput,
  SendMessageResponse
} from "@narayan-chat/shared";
import { AppError } from "../../utils/errors.js";
import { ConversationModel } from "../conversations/conversation.model.js";
import { ConversationMemberModel } from "../conversations/conversationMember.model.js";
import {
  assertValidObjectId,
  ensureConversationMembership
} from "../conversations/conversations.service.js";
import { getOrCreatePrivacySettings, isBlockedEitherWay } from "../privacy/privacy.service.js";
import { MessageModel, toEncryptedMessageDTO, type MessageDocument } from "./message.model.js";
import { MessageReceiptModel, toMessageReceiptDTO } from "./messageReceipt.model.js";

export interface StoredMessageResult extends SendMessageResponse {
  participantIds: string[];
}

export interface ReceiptUpdateResult {
  receipt: MessageReceiptDTO;
  changed: boolean;
  senderId: string;
  participantIds: string[];
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

async function resolveDuplicateMessage(
  senderId: string,
  senderDeviceId: string,
  clientMessageId: string,
  expectedConversationId: string
): Promise<MessageDocument | null> {
  const existing = await MessageModel.findOne({
    senderId,
    senderDeviceId,
    clientMessageId
  });

  if (!existing) {
    return null;
  }

  if (existing.conversationId.toString() !== expectedConversationId) {
    throw new AppError(
      409,
      "CLIENT_MESSAGE_ID_CONFLICT",
      "clientMessageId was already used for a different conversation"
    );
  }

  return existing;
}

export async function sendEncryptedMessage(
  senderId: string,
  senderDeviceId: string,
  input: SendMessageInput
): Promise<StoredMessageResult> {
  const conversation = await ensureConversationMembership(input.conversationId, senderId);
  const participantIds = conversation.participants.map((id) => id.toString());

  if (conversation.type === "private") {
    const peerId = participantIds.find((id) => id !== senderId);
    if (peerId && (await isBlockedEitherWay(senderId, peerId))) {
      throw new AppError(403, "USER_BLOCKED", "Messaging is blocked between these users");
    }
  }

  // Check idempotency before bumping conversation sequence counter
  const preExisting = await resolveDuplicateMessage(
    senderId,
    senderDeviceId,
    input.clientMessageId,
    input.conversationId
  );

  if (preExisting) {
    return {
      message: toEncryptedMessageDTO(preExisting),
      duplicate: true,
      participantIds
    };
  }

  // Atomically allocate a strictly monotonic sequence number for this conversation
  const updatedConversation = await ConversationModel.findByIdAndUpdate(
    conversation._id,
    {
      $inc: { lastMessageSeq: 1 },
      $set: { lastMessageAt: new Date() }
    },
    { new: true }
  );

  if (!updatedConversation) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");
  }

  let expiresAt: Date | null = input.expiresAt ? new Date(input.expiresAt) : null;
  if (!expiresAt && input.expiresAt === undefined) {
    const senderPrivacy = await getOrCreatePrivacySettings(senderId);
    if (senderPrivacy.disappearingMessageDefaultSeconds) {
      expiresAt = new Date(Date.now() + senderPrivacy.disappearingMessageDefaultSeconds * 1000);
    }
  }

  try {
    const message = await MessageModel.create({
      conversationId: conversation._id,
      senderId,
      senderDeviceId,
      clientMessageId: input.clientMessageId,
      seq: updatedConversation.lastMessageSeq,
      type: input.type,
      ciphertext: input.ciphertext,
      protocolVersion: input.protocolVersion,
      expiresAt
    });

    return {
      message: toEncryptedMessageDTO(message),
      duplicate: false,
      participantIds
    };
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      const existing = await resolveDuplicateMessage(
        senderId,
        senderDeviceId,
        input.clientMessageId,
        input.conversationId
      );
      if (existing) {
        return {
          message: toEncryptedMessageDTO(existing),
          duplicate: true,
          participantIds
        };
      }
    }
    throw err;
  }
}

export async function listConversationMessages(
  userId: string,
  conversationId: string,
  options: { cursor?: number; afterSeq?: number; limit: number }
): Promise<PaginatedMessagesResponse> {
  const conversation = await ensureConversationMembership(conversationId, userId);

  if (options.cursor !== undefined && options.afterSeq !== undefined) {
    throw new AppError(400, "INVALID_QUERY", "Provide either cursor or afterSeq, not both");
  }

  // Forward catch-up mode for reconnect/offline recovery (ascending by seq)
  if (options.afterSeq !== undefined) {
    const docs = await MessageModel.find({
      conversationId,
      seq: { $gt: options.afterSeq }
    })
      .sort({ seq: 1 })
      .limit(options.limit + 1);

    const hasMore = docs.length > options.limit;
    const page = hasMore ? docs.slice(0, options.limit) : docs;
    const lastItem = page.at(-1);

    return {
      messages: page.map(toEncryptedMessageDTO),
      nextCursor: hasMore && lastItem ? lastItem.seq : null,
      hasMore,
      lastMessageSeq: conversation.lastMessageSeq
    };
  }

  // Backward cursor pagination (newest -> oldest in query, returned in descending seq order)
  const filter: Record<string, unknown> = { conversationId };
  if (options.cursor !== undefined) {
    filter.seq = { $lt: options.cursor };
  }

  const docs = await MessageModel.find(filter)
    .sort({ seq: -1 })
    .limit(options.limit + 1);

  const hasMore = docs.length > options.limit;
  const page = hasMore ? docs.slice(0, options.limit) : docs;
  const lastItem = page.at(-1);

  return {
    messages: page.map(toEncryptedMessageDTO),
    nextCursor: hasMore && lastItem ? lastItem.seq : null,
    hasMore,
    lastMessageSeq: conversation.lastMessageSeq
  };
}

export async function recordMessageReceipt(
  userId: string,
  deviceId: string,
  messageId: string,
  requestedStatus: ReceiptStatus
): Promise<ReceiptUpdateResult> {
  assertValidObjectId(messageId, "messageId");

  const message = await MessageModel.findById(messageId);
  if (!message) {
    throw new AppError(404, "MESSAGE_NOT_FOUND", "Message not found");
  }

  const conversation = await ensureConversationMembership(
    message.conversationId.toString(),
    userId
  );

  if (message.senderId.toString() === userId) {
    throw new AppError(400, "INVALID_RECEIPT", "Sender cannot submit a delivery/read receipt for their own message");
  }

  let effectiveStatus: ReceiptStatus = requestedStatus;
  if (requestedStatus === "read") {
    const [senderPrivacy, recipientPrivacy] = await Promise.all([
      getOrCreatePrivacySettings(message.senderId.toString()),
      getOrCreatePrivacySettings(userId)
    ]);
    if (!senderPrivacy.readReceiptsEnabled || !recipientPrivacy.readReceiptsEnabled) {
      effectiveStatus = "delivered";
    }
  }

  const participantIds = conversation.participants.map((id) => id.toString());
  const now = new Date();

  let receipt = await MessageReceiptModel.findOne({
    messageId: message._id,
    recipientUserId: userId,
    recipientDeviceId: deviceId
  });

  let changed = false;

  if (!receipt) {
    try {
      receipt = await MessageReceiptModel.create({
        messageId: message._id,
        conversationId: message.conversationId,
        recipientUserId: userId,
        recipientDeviceId: deviceId,
        status: effectiveStatus,
        deliveredAt: now,
        readAt: effectiveStatus === "read" ? now : null
      });
      changed = true;
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        receipt = await MessageReceiptModel.findOne({
          messageId: message._id,
          recipientUserId: userId,
          recipientDeviceId: deviceId
        });
        if (!receipt) {
          throw err;
        }
      } else {
        throw err;
      }
    }
  } else if (effectiveStatus === "read" && receipt.status !== "read") {
    receipt.status = "read";
    if (!receipt.deliveredAt) {
      receipt.deliveredAt = now;
    }
    receipt.readAt = now;
    await receipt.save();
    changed = true;
  }

  if (changed) {
    const maxUpdate: Record<string, number> = { lastDeliveredSeq: message.seq };
    if (effectiveStatus === "read") {
      maxUpdate.lastReadSeq = message.seq;
    }
    await ConversationMemberModel.updateOne(
      { conversationId: message.conversationId, userId },
      { $max: maxUpdate }
    );
  }

  return {
    receipt: toMessageReceiptDTO(receipt),
    changed,
    senderId: message.senderId.toString(),
    participantIds
  };
}
