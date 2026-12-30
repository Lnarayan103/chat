import { Schema, model } from "mongoose";
import { GROUP_ROLES } from "@narayan-chat/shared";
const conversationMemberSchema = new Schema({
    conversationId: {
        type: Schema.Types.ObjectId,
        ref: "Conversation",
        required: true
    },
    userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    role: {
        type: String,
        enum: GROUP_ROLES,
        default: "member"
    },
    joinedAt: {
        type: Date,
        default: () => new Date()
    },
    lastDeliveredSeq: {
        type: Number,
        default: 0
    },
    lastReadSeq: {
        type: Number,
        default: 0
    }
}, {
    collection: "conversationMembers",
    timestamps: false
});
conversationMemberSchema.index({ conversationId: 1, userId: 1 }, { unique: true });
conversationMemberSchema.index({ userId: 1, conversationId: 1 });
export const ConversationMemberModel = model("ConversationMember", conversationMemberSchema);
export function toConversationMemberDTO(member) {
    return {
        conversationId: member.conversationId.toString(),
        userId: member.userId.toString(),
        role: member.role,
        joinedAt: member.joinedAt.toISOString(),
        lastDeliveredSeq: member.lastDeliveredSeq,
        lastReadSeq: member.lastReadSeq
    };
}
//# sourceMappingURL=conversationMember.model.js.map