import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { type EncryptedMessageDTO } from "@narayan-chat/shared";
declare const messageSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}, {
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    conversationId: import("mongoose").Types.ObjectId;
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    expiresAt?: NativeDate | null | undefined;
    createdAt: NativeDate;
}, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    conversationId: import("mongoose").Types.ObjectId;
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    expiresAt?: NativeDate | null | undefined;
    createdAt: NativeDate;
}>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}>> & import("mongoose").FlatRecord<{
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    conversationId: import("mongoose").Types.ObjectId;
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    expiresAt?: NativeDate | null | undefined;
    createdAt: NativeDate;
}> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type Message = InferSchemaType<typeof messageSchema>;
export type MessageDocument = HydratedDocument<Message>;
export declare const MessageModel: import("mongoose").Model<{
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    conversationId: import("mongoose").Types.ObjectId;
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    expiresAt?: NativeDate | null | undefined;
    createdAt: NativeDate;
}, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    conversationId: import("mongoose").Types.ObjectId;
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    expiresAt?: NativeDate | null | undefined;
    createdAt: NativeDate;
}, {}, {}> & {
    type: "text" | "image" | "video" | "audio" | "file" | "system";
    conversationId: import("mongoose").Types.ObjectId;
    ciphertext: string;
    senderId: import("mongoose").Types.ObjectId;
    senderDeviceId: string;
    clientMessageId: string;
    seq: number;
    protocolVersion: number;
    expiresAt?: NativeDate | null | undefined;
    createdAt: NativeDate;
} & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function toEncryptedMessageDTO(message: MessageDocument): EncryptedMessageDTO;
export {};
//# sourceMappingURL=message.model.d.ts.map