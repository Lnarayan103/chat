import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { type ConversationDTO, type PublicUserDTO } from "@narayan-chat/shared";
declare const conversationSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    type: "private" | "group";
    participants: import("mongoose").Types.ObjectId[];
    lastMessageSeq: number;
    avatar?: string | null | undefined;
    participantKey?: string | null | undefined;
    title?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    type: "private" | "group";
    participants: import("mongoose").Types.ObjectId[];
    lastMessageSeq: number;
    avatar?: string | null | undefined;
    participantKey?: string | null | undefined;
    title?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & import("mongoose").FlatRecord<{
    type: "private" | "group";
    participants: import("mongoose").Types.ObjectId[];
    lastMessageSeq: number;
    avatar?: string | null | undefined;
    participantKey?: string | null | undefined;
    title?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type Conversation = InferSchemaType<typeof conversationSchema>;
export type ConversationDocument = HydratedDocument<Conversation>;
export declare const ConversationModel: import("mongoose").Model<{
    type: "private" | "group";
    participants: import("mongoose").Types.ObjectId[];
    lastMessageSeq: number;
    avatar?: string | null | undefined;
    participantKey?: string | null | undefined;
    title?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    type: "private" | "group";
    participants: import("mongoose").Types.ObjectId[];
    lastMessageSeq: number;
    avatar?: string | null | undefined;
    participantKey?: string | null | undefined;
    title?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}> & {
    type: "private" | "group";
    participants: import("mongoose").Types.ObjectId[];
    lastMessageSeq: number;
    avatar?: string | null | undefined;
    participantKey?: string | null | undefined;
    title?: string | null | undefined;
    lastMessageAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function buildPrivateParticipantKey(userA: string, userB: string): string;
export declare function toConversationDTO(conversation: ConversationDocument, participantProfiles?: PublicUserDTO[]): ConversationDTO;
export {};
//# sourceMappingURL=conversation.model.d.ts.map