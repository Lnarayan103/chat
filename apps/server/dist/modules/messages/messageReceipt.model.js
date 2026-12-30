import { Schema, model } from "mongoose";
import { RECEIPT_STATUSES } from "@narayan-chat/shared";
const messageReceiptSchema = new Schema({
    messageId: {
        type: Schema.Types.ObjectId,
        ref: "Message",
        required: true
    },
    conversationId: {
        type: Schema.Types.ObjectId,
        ref: "Conversation",
        required: true
    },
    recipientUserId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    recipientDeviceId: {
        type: String,
        required: true,
        trim: true,
        maxlength: 128
    },
    status: {
        type: String,
        enum: RECEIPT_STATUSES,
        required: true
    },
    deliveredAt: {
        type: Date,
        default: null
    },
    readAt: {
        type: Date,
        default: null
    }
}, {
    collection: "messageReceipts",
    timestamps: true
});
messageReceiptSchema.index({ messageId: 1, recipientUserId: 1, recipientDeviceId: 1 }, { unique: true });
messageReceiptSchema.index({ conversationId: 1, recipientUserId: 1, status: 1 });
export const MessageReceiptModel = model("MessageReceipt", messageReceiptSchema);
export function toMessageReceiptDTO(receipt) {
    return {
        messageId: receipt.messageId.toString(),
        conversationId: receipt.conversationId.toString(),
        recipientUserId: receipt.recipientUserId.toString(),
        recipientDeviceId: receipt.recipientDeviceId,
        status: receipt.status,
        deliveredAt: receipt.deliveredAt ? receipt.deliveredAt.toISOString() : null,
        readAt: receipt.readAt ? receipt.readAt.toISOString() : null
    };
}
//# sourceMappingURL=messageReceipt.model.js.map