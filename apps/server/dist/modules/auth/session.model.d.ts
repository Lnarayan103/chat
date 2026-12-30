import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
declare const sessionSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    refreshTokenHash: string;
    familyId: string;
    expiresAt: NativeDate;
    revokedAt?: NativeDate | null | undefined;
    replacedByTokenHash?: string | null | undefined;
    userAgent?: string | null | undefined;
    ipAddress?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    refreshTokenHash: string;
    familyId: string;
    expiresAt: NativeDate;
    revokedAt?: NativeDate | null | undefined;
    replacedByTokenHash?: string | null | undefined;
    userAgent?: string | null | undefined;
    ipAddress?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & import("mongoose").FlatRecord<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    refreshTokenHash: string;
    familyId: string;
    expiresAt: NativeDate;
    revokedAt?: NativeDate | null | undefined;
    replacedByTokenHash?: string | null | undefined;
    userAgent?: string | null | undefined;
    ipAddress?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type Session = InferSchemaType<typeof sessionSchema>;
export type SessionDocument = HydratedDocument<Session>;
export declare const SessionModel: import("mongoose").Model<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    refreshTokenHash: string;
    familyId: string;
    expiresAt: NativeDate;
    revokedAt?: NativeDate | null | undefined;
    replacedByTokenHash?: string | null | undefined;
    userAgent?: string | null | undefined;
    ipAddress?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    refreshTokenHash: string;
    familyId: string;
    expiresAt: NativeDate;
    revokedAt?: NativeDate | null | undefined;
    replacedByTokenHash?: string | null | undefined;
    userAgent?: string | null | undefined;
    ipAddress?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}> & {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceDocId: import("mongoose").Types.ObjectId;
    refreshTokenHash: string;
    familyId: string;
    expiresAt: NativeDate;
    revokedAt?: NativeDate | null | undefined;
    replacedByTokenHash?: string | null | undefined;
    userAgent?: string | null | undefined;
    ipAddress?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export {};
//# sourceMappingURL=session.model.d.ts.map