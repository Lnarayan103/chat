import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { type PublicUserDTO } from "@narayan-chat/shared";
declare const userSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    status: "active" | "suspended" | "deleted";
    username: string;
    displayName: string;
    passwordHash: string;
    bio: string;
    email?: string | null | undefined;
    avatar?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    status: "active" | "suspended" | "deleted";
    username: string;
    displayName: string;
    passwordHash: string;
    bio: string;
    email?: string | null | undefined;
    avatar?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & import("mongoose").FlatRecord<{
    status: "active" | "suspended" | "deleted";
    username: string;
    displayName: string;
    passwordHash: string;
    bio: string;
    email?: string | null | undefined;
    avatar?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;
export declare const UserModel: import("mongoose").Model<{
    status: "active" | "suspended" | "deleted";
    username: string;
    displayName: string;
    passwordHash: string;
    bio: string;
    email?: string | null | undefined;
    avatar?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    status: "active" | "suspended" | "deleted";
    username: string;
    displayName: string;
    passwordHash: string;
    bio: string;
    email?: string | null | undefined;
    avatar?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}> & {
    status: "active" | "suspended" | "deleted";
    username: string;
    displayName: string;
    passwordHash: string;
    bio: string;
    email?: string | null | undefined;
    avatar?: string | null | undefined;
} & import("mongoose").DefaultTimestampProps & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function toPublicUserDTO(user: UserDocument): PublicUserDTO;
export {};
//# sourceMappingURL=user.model.d.ts.map