import type { ConversationDTO } from "@narayan-chat/shared";
import { type ConversationDocument } from "./conversation.model.js";
export declare function assertValidObjectId(id: string, label?: string): void;
export declare function ensureConversationMembership(conversationId: string, userId: string): Promise<ConversationDocument>;
export declare function ensureMemberRecords(conversationId: string, participantIds: string[]): Promise<void>;
export declare function createOrGetPrivateConversation(currentUserId: string, participantId: string): Promise<{
    conversation: ConversationDTO;
    created: boolean;
}>;
export declare function listUserConversations(userId: string): Promise<ConversationDTO[]>;
export declare function getUserConversationIds(userId: string): Promise<string[]>;
//# sourceMappingURL=conversations.service.d.ts.map