import { Schema, model } from "mongoose";
import { CONVERSATION_TYPES } from "@narayan-chat/shared";
const conversationSchema = new Schema({
    type: {
        type: String,
        enum: CONVERSATION_TYPES,
        required: true,
        default: "private"
    },
    participants: {
        type: [Schema.Types.ObjectId],
        ref: "User",
        required: true,
        validate: {
            validator: (value) => value.length >= 2,
            message: "Conversation must have at least 2 participants"
        }
    },
    // Deterministic sorted key ("idA:idB") for private chats to prevent duplicates under concurrency
    participantKey: {
        type: String,
        default: null
    },
    title: {
        type: String,
        trim: true,
        maxlength: 120,
        default: null
    },
    avatar: {
        type: String,
        default: null
    },
    lastMessageAt: {
        type: Date,
        default: null
    },
    lastMessageSeq: {
        type: Number,
        default: 0
    }
}, {
    collection: "conversations",
    timestamps: true
});
conversationSchema.index({ participants: 1, lastMessageAt: -1 });
conversationSchema.index({ participantKey: 1 }, {
    unique: true,
    partialFilterExpression: {
        type: "private",
        participantKey: { $type: "string" }
    }
});
export const ConversationModel = model("Conversation", conversationSchema);
export function buildPrivateParticipantKey(userA, userB) {
    return [userA, userB].sort().join(":");
}
export function toConversationDTO(conversation, participantProfiles) {
    return {
        id: conversation._id.toString(),
        type: conversation.type,
        participants: conversation.participants.map((id) => id.toString()),
        ...(participantProfiles ? { participantProfiles } : {}),
        title: conversation.title ?? null,
        avatar: conversation.avatar ?? null,
        lastMessageAt: conversation.lastMessageAt ? conversation.lastMessageAt.toISOString() : null,
        lastMessageSeq: conversation.lastMessageSeq,
        createdAt: conversation.createdAt.toISOString(),
        updatedAt: conversation.updatedAt.toISOString()
    };
}
//# sourceMappingURL=conversation.model.js.map