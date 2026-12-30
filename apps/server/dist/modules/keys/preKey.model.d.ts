import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
declare const preKeySchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}, {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    consumed: boolean;
    keyId: number;
    publicKey: string;
    kind: "ec" | "kem";
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    signature?: string | null | undefined;
    createdAt: NativeDate;
}, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    consumed: boolean;
    keyId: number;
    publicKey: string;
    kind: "ec" | "kem";
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    signature?: string | null | undefined;
    createdAt: NativeDate;
}>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: {
        createdAt: true;
        updatedAt: false;
    };
}>> & import("mongoose").FlatRecord<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    consumed: boolean;
    keyId: number;
    publicKey: string;
    kind: "ec" | "kem";
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    signature?: string | null | undefined;
    createdAt: NativeDate;
}> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type PreKey = InferSchemaType<typeof preKeySchema>;
export type PreKeyDocument = HydratedDocument<PreKey>;
export declare const PreKeyModel: import("mongoose").Model<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    consumed: boolean;
    keyId: number;
    publicKey: string;
    kind: "ec" | "kem";
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    signature?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    consumed: boolean;
    keyId: number;
    publicKey: string;
    kind: "ec" | "kem";
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    signature?: string | null | undefined;
    createdAt: NativeDate;
}, {}, {}> & {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    consumed: boolean;
    keyId: number;
    publicKey: string;
    kind: "ec" | "kem";
    consumedAt?: NativeDate | null | undefined;
    consumedByUserId?: import("mongoose").Types.ObjectId | null | undefined;
    consumedByDeviceId?: string | null | undefined;
    signature?: string | null | undefined;
    createdAt: NativeDate;
} & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export {};
//# sourceMappingURL=preKey.model.d.ts.map