import type { MessageReceiptDTO, PaginatedMessagesResponse, ReceiptStatus, SendMessageInput, SendMessageResponse } from "@narayan-chat/shared";
export interface StoredMessageResult extends SendMessageResponse {
    participantIds: string[];
}
export interface ReceiptUpdateResult {
    receipt: MessageReceiptDTO;
    changed: boolean;
    senderId: string;
    participantIds: string[];
}
export declare function sendEncryptedMessage(senderId: string, senderDeviceId: string, input: SendMessageInput): Promise<StoredMessageResult>;
export declare function listConversationMessages(userId: string, conversationId: string, options: {
    cursor?: number;
    afterSeq?: number;
    limit: number;
}): Promise<PaginatedMessagesResponse>;
export declare function recordMessageReceipt(userId: string, deviceId: string, messageId: string, requestedStatus: ReceiptStatus): Promise<ReceiptUpdateResult>;
//# sourceMappingURL=messages.service.d.ts.map