import mongoose, { type HydratedDocument, type InferSchemaType } from "mongoose";
export type CleanupJobStatus = "pending" | "retrying" | "completed" | "dead_letter";
declare const mediaCleanupOutboxSchema: mongoose.Schema<any, mongoose.Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    timestamps: true;
    collection: string;
}, {
    status: "pending" | "completed" | "retrying" | "dead_letter";
    userId: string;
    storageKey: string;
    attachmentId: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: NativeDate;
    completedAt?: NativeDate | null | undefined;
    lastError?: string | null | undefined;
} & mongoose.DefaultTimestampProps, mongoose.Document<unknown, {}, mongoose.FlatRecord<{
    status: "pending" | "completed" | "retrying" | "dead_letter";
    userId: string;
    storageKey: string;
    attachmentId: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: NativeDate;
    completedAt?: NativeDate | null | undefined;
    lastError?: string | null | undefined;
} & mongoose.DefaultTimestampProps>, {}, mongoose.MergeType<mongoose.DefaultSchemaOptions, {
    timestamps: true;
    collection: string;
}>> & mongoose.FlatRecord<{
    status: "pending" | "completed" | "retrying" | "dead_letter";
    userId: string;
    storageKey: string;
    attachmentId: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: NativeDate;
    completedAt?: NativeDate | null | undefined;
    lastError?: string | null | undefined;
} & mongoose.DefaultTimestampProps> & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}>;
export type MediaCleanupOutboxType = InferSchemaType<typeof mediaCleanupOutboxSchema>;
export type MediaCleanupOutboxDocument = HydratedDocument<MediaCleanupOutboxType>;
export declare const MediaCleanupOutboxModel: mongoose.Model<{
    status: "pending" | "completed" | "retrying" | "dead_letter";
    userId: string;
    storageKey: string;
    attachmentId: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: NativeDate;
    completedAt?: NativeDate | null | undefined;
    lastError?: string | null | undefined;
} & mongoose.DefaultTimestampProps, {}, {}, {}, mongoose.Document<unknown, {}, {
    status: "pending" | "completed" | "retrying" | "dead_letter";
    userId: string;
    storageKey: string;
    attachmentId: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: NativeDate;
    completedAt?: NativeDate | null | undefined;
    lastError?: string | null | undefined;
} & mongoose.DefaultTimestampProps, {}, {}> & {
    status: "pending" | "completed" | "retrying" | "dead_letter";
    userId: string;
    storageKey: string;
    attachmentId: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: NativeDate;
    completedAt?: NativeDate | null | undefined;
    lastError?: string | null | undefined;
} & mongoose.DefaultTimestampProps & {
    _id: mongoose.Types.ObjectId;
} & {
    __v: number;
}, any>;
export {};
//# sourceMappingURL=cleanup.models.d.ts.map