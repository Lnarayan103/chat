import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { type MessageReceiptDTO } from "@narayan-chat/shared";
declare const messageReceiptSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    status: "read" | "delivered";
    conversationId: import("mongoose").Types.ObjectId;
    messageId: import("mongoose").Types.ObjectId;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    deliveredAt?: NativeDate | null | undefined;
    readAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    status: "read" | "delivered";
    conversationId: import("mongoose").Types.ObjectId;
    messageId: import("mongoose").Types.ObjectId;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    deliveredAt?: NativeDate | null | undefined;
    readAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & import("mongoose").FlatRecord<{
    status: "read" | "delivered";
    conversationId: import("mongoose").Types.ObjectId;
    messageId: import("mongoose").Types.ObjectId;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    deliveredAt?: NativeDate | null | undefined;
    readAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type MessageReceipt = InferSchemaType<typeof messageReceiptSchema>;
export type MessageReceiptDocument = HydratedDocument<MessageReceipt>;
export declare const MessageReceiptModel: import("mongoose").Model<{
    status: "read" | "delivered";
    conversationId: import("mongoose").Types.ObjectId;
    messageId: import("mongoose").Types.ObjectId;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    deliveredAt?: NativeDate | null | undefined;
    readAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    status: "read" | "delivered";
    conversationId: import("mongoose").Types.ObjectId;
    messageId: import("mongoose").Types.ObjectId;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    deliveredAt?: NativeDate | null | undefined;
    readAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}> & {
    status: "read" | "delivered";
    conversationId: import("mongoose").Types.ObjectId;
    messageId: import("mongoose").Types.ObjectId;
    recipientUserId: import("mongoose").Types.ObjectId;
    recipientDeviceId: string;
    deliveredAt?: NativeDate | null | undefined;
    readAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function toMessageReceiptDTO(receipt: MessageReceiptDocument): MessageReceiptDTO;
export {};
//# sourceMappingURL=messageReceipt.model.d.ts.map