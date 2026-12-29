import { Schema, model, type HydratedDocument, type InferSchemaType } from "mongoose";
import { MESSAGE_TYPES, type EncryptedMessageDTO } from "@narayan-chat/shared";

const messageSchema = new Schema(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    senderDeviceId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128
    },
    // Client-generated idempotency key scoped to (senderId, senderDeviceId)
    clientMessageId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128
    },
    // Strictly monotonic per-conversation sequence number for ordering, pagination, and sync
    seq: {
      type: Number,
      required: true,
      min: 1
    },
    type: {
      type: String,
      enum: MESSAGE_TYPES,
      default: "text"
    },
    // Opaque client-supplied encrypted payload only. Never store plaintext on the server.
    ciphertext: {
      type: String,
      required: true,
      maxlength: 65536
    },
    protocolVersion: {
      type: Number,
      required: true,
      default: 1
    },
    expiresAt: {
      type: Date,
      default: null
    }
  },
  {
    collection: "messages",
    timestamps: { createdAt: true, updatedAt: false }
  }
);

messageSchema.index({ senderId: 1, senderDeviceId: 1, clientMessageId: 1 }, { unique: true });
messageSchema.index({ conversationId: 1, seq: -1 }, { unique: true });
messageSchema.index({ conversationId: 1, createdAt: -1 });
messageSchema.index(
  { expiresAt: 1 },
  {
    expireAfterSeconds: 0,
    partialFilterExpression: { expiresAt: { $type: "date" } }
  }
);

export type Message = InferSchemaType<typeof messageSchema>;
export type MessageDocument = HydratedDocument<Message>;

export const MessageModel = model<Message>("Message", messageSchema);

export function toEncryptedMessageDTO(message: MessageDocument): EncryptedMessageDTO {
  return {
    id: message._id.toString(),
    conversationId: message.conversationId.toString(),
    senderId: message.senderId.toString(),
    senderDeviceId: message.senderDeviceId,
    clientMessageId: message.clientMessageId,
    seq: message.seq,
    type: message.type,
    ciphertext: message.ciphertext,
    protocolVersion: message.protocolVersion,
    createdAt: message.createdAt.toISOString(),
    expiresAt: message.expiresAt ? message.expiresAt.toISOString() : null
  };
}
