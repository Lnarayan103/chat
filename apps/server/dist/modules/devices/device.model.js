import { Schema, model } from "mongoose";
const deviceSchema = new Schema({
    userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    deviceId: {
        type: String,
        required: true,
        trim: true,
        maxlength: 128
    },
    deviceName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 80
    },
    identityPublicKey: {
        type: String,
        default: null
    },
    registrationId: {
        type: Number,
        default: null
    },
    lastSeen: {
        type: Date,
        default: () => new Date()
    },
    revoked: {
        type: Boolean,
        default: false
    },
    revokedAt: {
        type: Date,
        default: null
    }
}, {
    collection: "devices",
    timestamps: true
});
deviceSchema.index({ userId: 1, deviceId: 1 }, { unique: true });
deviceSchema.index({ userId: 1, revoked: 1 });
export const DeviceModel = model("Device", deviceSchema);
export function toDeviceDTO(device) {
    return {
        id: device._id.toString(),
        userId: device.userId.toString(),
        deviceId: device.deviceId,
        deviceName: device.deviceName,
        identityPublicKey: device.identityPublicKey ?? null,
        registrationId: device.registrationId ?? null,
        lastSeen: device.lastSeen.toISOString(),
        revoked: device.revoked,
        createdAt: device.createdAt.toISOString()
    };
}
//# sourceMappingURL=device.model.js.map