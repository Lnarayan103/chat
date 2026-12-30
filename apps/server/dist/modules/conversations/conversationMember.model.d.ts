import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { type ConversationMemberDTO } from "@narayan-chat/shared";
declare const conversationMemberSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: false;
}, {
    userId: import("mongoose").Types.ObjectId;
    conversationId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    lastDeliveredSeq: number;
    lastReadSeq: number;
}, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    userId: import("mongoose").Types.ObjectId;
    conversationId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    lastDeliveredSeq: number;
    lastReadSeq: number;
}>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: false;
}>> & import("mongoose").FlatRecord<{
    userId: import("mongoose").Types.ObjectId;
    conversationId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    lastDeliveredSeq: number;
    lastReadSeq: number;
}> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type ConversationMember = InferSchemaType<typeof conversationMemberSchema>;
export type ConversationMemberDocument = HydratedDocument<ConversationMember>;
export declare const ConversationMemberModel: import("mongoose").Model<{
    userId: import("mongoose").Types.ObjectId;
    conversationId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    lastDeliveredSeq: number;
    lastReadSeq: number;
}, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    userId: import("mongoose").Types.ObjectId;
    conversationId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    lastDeliveredSeq: number;
    lastReadSeq: number;
}, {}, {}> & {
    userId: import("mongoose").Types.ObjectId;
    conversationId: import("mongoose").Types.ObjectId;
    role: "owner" | "admin" | "member";
    joinedAt: NativeDate;
    lastDeliveredSeq: number;
    lastReadSeq: number;
} & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function toConversationMemberDTO(member: ConversationMemberDocument): ConversationMemberDTO;
export {};
//# sourceMappingURL=conversationMember.model.d.ts.map