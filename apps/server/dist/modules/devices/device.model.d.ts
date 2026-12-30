import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import type { DeviceDTO } from "@narayan-chat/shared";
declare const deviceSchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceName: string;
    lastSeen: NativeDate;
    revoked: boolean;
    identityPublicKey?: string | null | undefined;
    registrationId?: number | null | undefined;
    revokedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceName: string;
    lastSeen: NativeDate;
    revoked: boolean;
    identityPublicKey?: string | null | undefined;
    registrationId?: number | null | undefined;
    revokedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & import("mongoose").FlatRecord<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceName: string;
    lastSeen: NativeDate;
    revoked: boolean;
    identityPublicKey?: string | null | undefined;
    registrationId?: number | null | undefined;
    revokedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type Device = InferSchemaType<typeof deviceSchema>;
export type DeviceDocument = HydratedDocument<Device>;
export declare const DeviceModel: import("mongoose").Model<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceName: string;
    lastSeen: NativeDate;
    revoked: boolean;
    identityPublicKey?: string | null | undefined;
    registrationId?: number | null | undefined;
    revokedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceName: string;
    lastSeen: NativeDate;
    revoked: boolean;
    identityPublicKey?: string | null | undefined;
    registrationId?: number | null | undefined;
    revokedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}> & {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    deviceName: string;
    lastSeen: NativeDate;
    revoked: boolean;
    identityPublicKey?: string | null | undefined;
    registrationId?: number | null | undefined;
    revokedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export declare function toDeviceDTO(device: DeviceDocument): DeviceDTO;
export {};
//# sourceMappingURL=device.model.d.ts.map